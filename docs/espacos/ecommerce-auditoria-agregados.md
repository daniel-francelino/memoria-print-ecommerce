# Auditoria dos agregados de dinheiro (lote L15)

Data: 2026-11-27. Autor: `financial-auditor`. **Somente leitura.** Nenhum código ou SQL foi alterado nem executado; tudo abaixo vem da leitura das **últimas definições** nas migrações (conferidas com grep por `create [or replace] (function|view) public.<nome>`) e do código em `src`.

Insumos: [ecommerce-execucao.md](ecommerce-execucao.md) linha L15; [auditoria do L14](../auditorias/ecommerce-L14-financeiro.md) (F1, F2, F3); migrações `20261201000100_money_currency.sql` e `20261201000200_money_currency_hardening.sql`.

## 1. Resumo

- Hoje, com `market_settings.multi_currency_ready = false`, **todo** valor em `orders`, `receivables` e `payments` é EUR (trava do L14). Nenhum agregado abaixo está errado **hoje**.
- **Nenhuma** função, view ou tela fora do módulo de mercados lê a coluna `currency`. Todas somam `*_cents` assumindo EUR, e a interface formata tudo com `CURRENCY = "EUR"`.
- `sales`, `sale_returns`, `sale_item_costs`, `expenses`, `expense_payments`, `purchases`, `pos_sessions`, `pos_cash_movements`, `fair_budget_items`, `production_cost_entries` **não têm moeda**.
- Problema que agrupar não resolve: **margem e resultado** subtraem custo (EUR: despesas, estimativas, compras) de receita que poderia estar em outra moeda. DI-4 proíbe conversão de câmbio, então a margem de uma venda não-EUR **não tem definição** hoje (decisão D-FX abaixo).
- Correções da lista do L14/F3: `fair_reinforce`, `fair_return`, `cancel_purchase`, `dashboard_week` e `dashboard_attention` **não somam dinheiro** (só quantidades, contagens ou listas). Ficam na tabela como "sem risco de soma", mas `dashboard_week` lista parcelas e pode ganhar valor depois.

## 2. Inventário: SQL

Legenda de "Assume EUR": **S** = sim, implícito (soma sem coluna de moeda). Correção: **G** = agrupar por `currency` e expor a moeda; **R** = rejeitar mistura (`raise 'mixed_currency'` ou filtro pela moeda base) ; **B** = restringir o domínio à moeda base por CHECK/gatilho; **X** = expor a moeda na saída.

### 2.1 Base: pedidos, recebíveis, pagamentos

| Objeto | Arquivo:linha (última def.) | O que agrega | Assume EUR | Risco com a trava liberada | Correção | Lote |
|---|---|---|---|---|---|---|
| `order_totals` (view) | `20261005000800_orders.sql:137` | `agreed_cents`, `current_cents` por pedido a partir de `order_items` | S | Por pedido é coerente (linhas herdam a moeda do pedido), mas não expõe `currency`; consumidores somam pedidos entre si | X (`o.currency`); estender com `order_charges` | L27 |
| `installment_calc` (view) | `20261005000900_payments.sql:93` | parcelas cobertas por `sum(payments.effect_cents)` do mesmo recebível | S | Dentro do recebível é coerente (L14 garante pagamento = moeda do recebível) | X (juntar `receivables.currency`) | L27 |
| `receivable_balances` (view) | `20261005000900_payments.sql:106` | `due_cents`, `received_cents`, `to_collect`, `to_refund` por recebível | S | Por linha coerente; sem coluna de moeda, quem soma linhas mistura | X (`r.currency`) | L27 |
| `receivable_overview` (view) | `20261005001000_sales.sql:123` | `receivable_balances` + pedido/venda/cliente | S | Lista em Pagamentos sem moeda; UI mostra € | X | L27 (SQL), L23 (UI) |
| `receivable_due` / `receivable_received` | `20261005000900_payments.sql:133`, `:140` | saldo de um recebível | S | Coerente por recebível | nenhuma (escopo de um recebível) | — |
| `receivable_create` | `20261005000900_payments.sql:146` | cria recebível e parcelas | S (omite `currency` → default EUR) | Recebível de pedido não-EUR falha com `currency_mismatch` (F2, fecha em falha) | receber `p_currency` ou derivar do pedido/venda | L27 |
| `orders_receivable` (gatilho) | `20261005000900_payments.sql:391` | total de `order_totals` vira base do recebível | S | idem F2 | propagar `new.currency` | L27 |
| `order_sync_receivable` | `20261015000100_order_line_changes.sql:34` | reajusta o devido a `order_totals.current_cents` | S | Coerente (mesmo pedido) enquanto a moeda for imutável | nenhuma além de X | — |
| `payments_record`, `refund_payment`, `reverse_payment` | `20261005000900_payments.sql:211`, `:292`, `:354` | gravam pagamentos | S (omitem `currency`) | F2: falham em recebível não-EUR | usar a moeda do recebível; `reverse_payment` copia `orig.currency` | L19/L20 (gateway), L27 (manuais) |
| `notify_scan_payments` | `20261005000900_payments.sql:427` (texto em `:447`) | valor em falta por parcela vencida | S, **"€" literal** no texto | Aviso "faltam 12,00 €" para dívida em GBP | X: formatar com a moeda do recebível (`to_char` + código ISO) | L27 (ou L26 junto das notificações de pagamento) |
| `send_order_quote` | `20261012000600_order_quotes.sql:61` (soma `:98`, snapshot `:101-113`) | total do orçamento gravado em `order_quotes.snapshot` | S | Snapshot imutável **sem moeda**, mostrado ao cliente no portal com € | incluir `'currency', o.currency` no snapshot; portal lê do snapshot (antigos = EUR) | L27 |
| `create_order` | `20261005000800_orders.sql` (insert `:259` segundo L14) | cria pedido | S (default EUR) | Pedido de loja precisa da moeda do mercado | função interna da loja com moeda explícita | L27 |

### 2.2 Vendas, custos e margem

| Objeto | Arquivo:linha | O que agrega | Assume EUR | Risco | Correção | Lote |
|---|---|---|---|---|---|---|
| `orders_generate_sale` (gatilho, **F1**) | `20261005001300_fairs.sql:785` (liga `:800-803`, `:831`; cria `:828`) | gera venda a partir do pedido concluído; liga o recebível existente à venda | S | Recebível do pedido (ex.: GBP) passa a apontar para venda **sem moeda**; tudo que soma `sales.total_cents` trata como EUR. Com `rid` nulo, `receivable_create` falha (F2) | Opção A da §4: copiar `new.currency` para `sales.currency` | L27 |
| `create_sale` / `pos_create_sale` | `20261005001300_fairs.sql:843` (`receivable_create` `:1017`); `20261007000100_pos.sql:298` | venda direta/feira/PDV e seu recebível sem pedido | S | Sempre EUR (default); correto se o domínio ficar restrito à base | B (venda sem pedido = moeda base) | L27 |
| `register_sale_return` | `20261005001300_fairs.sql:1042` (`:1093-1133`) | crédito de devolução por linha | S | Crédito herda implicitamente a moeda da venda; sem coluna | herdar de `sales.currency` (Opção A) | L27 |
| `sale_totals` (view) | `20261005001000_sales.sql:114` | `total - sum(credit)` por venda | S | Por venda coerente; sem moeda exposta | X (`s.currency`) | L27 |
| `sale_cost_snapshot` | `20261005001100_costs.sql:239` | custo da venda a partir de custos da OS ou estimativa da variação | S | Custo sempre EUR; venda pode não ser | depende de D-FX | L53-b (novo) |
| `sale_margin` (view) | `20261005001100_costs.sql:260` | `net_cents - sum(cost_cents)` por venda | S | **Mistura dentro da linha**: receita na moeda da venda menos custo EUR. Agrupar não resolve | margem `null` + `cost_currency_mismatch` para venda ≠ base até D-FX | L53-b |
| `order_item_costs_calc` / `order_item_costs` / `order_cost_summary` | `20261005001100_costs.sql:159`, `:206`, `:215` | custo estimado/apurado por linha e por OS (entradas, despesas alocadas, rateio) | S | Custo de POD da Gelato pode vir na moeda da cotação (L06: moeda da cotação = do mercado) e ser lançado como EUR | moeda do custo explícita ou regra "custo sempre na base" com conversão registrada (D-FX) | L53 (divergência de custo) |
| `orders_cost_estimates` | `20261005001100_costs.sql:274` | copia estimativa de custo na confirmação | S | idem | idem | L53 |

### 2.3 Relatórios (`20261005001200_reports.sql`)

Todos usam `report_sales_base`/`report_lines`, que somam `sales`/`sale_items` sem moeda. Com a Opção A, a correção padrão é **R no curto prazo** (filtrar pela moeda base e devolver à parte "vendas em outras moedas: N, não somadas") e **G depois** (um bloco por moeda), nunca soma cruzada.

| Objeto | Linha | O que agrega | Risco | Correção | Lote |
|---|---|---|---|---|---|
| `report_lines` | `:47` (`:70-73`) | receita líquida e custo por linha de venda | linhas de moedas diferentes lado a lado sem moeda | X + filtro `p_currency` | L53-b |
| `report_sales_base` | `:90` (`:100-111`) | receita (+ frete opcional), unidades, devoluções, custo por venda | idem | X + filtro | L53-b |
| `report_overview` | `:116` (vendas `:139-143`; opex `:176`; caixa `:196-201`; saldos `:203-208`; fornecedores `:212`; encomendas abertas `:217-220`) | receita, custo, margem %, resultado (receita − custo − opex), caixa recebido, a receber, vencido, fornecedores, carteira | soma cruzada em todos os blocos; margem/resultado mistura receita não-EUR com custo e opex EUR | R agora; G por moeda para caixa/saldos/carteira; resultado só na base | L53-b |
| `report_series` | `:228` (`:252`) | série temporal de receita/custo | soma cruzada por balde | R/G | L53-b |
| `report_top_items` | `:264` (`:294`) | ranking por receita | ranking mistura moedas (ordem errada) | R (ranking só na base) | L53-b |
| `report_channels` | `:314` (`:325-331`) | receita por canal; ordena por soma | canal "site" com GBP+EUR somados | R/G | L53-b |
| `report_fairs` | `20261005001300_fairs.sql:1194` (última def.) | receita, custo, despesas da feira, resultado | feiras são presenciais (EUR); risco só se venda de pedido não-EUR tiver `fair_id` | B (feira = base) + R | L53-b |
| `report_cashflow` | `:384` (`:403-414`) | recebimentos, reembolsos, estornos por balde vs. pagamentos a fornecedores | caixa em GBP somado com EUR e comparado a fornecedores em EUR | G por moeda (fornecedores ficam na base) | L53-b |

### 2.4 PDV e feiras

| Objeto | Arquivo:linha | O que agrega | Risco | Correção | Lote |
|---|---|---|---|---|---|
| `pos_session_totals` | `20261007000400_pos_orders.sql:26` | vendas da sessão, pagamentos por método, depósitos de encomendas criadas no PDV, caixa esperado | gaveta física é EUR; risco só se um pedido/venda não-EUR entrar na sessão | B: venda/pedido com `pos_session_id` só na moeda base (gatilho) | L27 |
| `pos_close_session` | `20261007000100_pos.sql:236` (`:256`, limite 200 = "2 €" em `errors.ts:132`) | diferença contada vs. esperada | idem | B | L27 |
| `pos_sessions_list` | `20261007000100_pos.sql:336` | `sum(sales.total_cents)` por sessão | idem | B | L27 |
| `pos_session_sales` | `20261007000300_pos_sales.sql:5` | total, devoluções, recebido, a receber, pagamentos por método por venda | idem | B | L27 |
| `pos_sessions_page` | `20261010000100_pos_audit.sql:8` | igual a `pos_sessions_list` paginado | idem | B | L27 |
| `fair_balance` | `20261005001400_fairs_fixes.sql:7` (somas entre `:37` e `:93`) | receita, custo, vendas posteriores via pedido, encomendas da feira (`order_totals`), despesas, a receber | encomenda feita na feira e paga em outra moeda entraria na soma | B (feira = base) ou R | L27 |
| `close_fair_balance` | `20261005001300_fairs.sql:363` | copia orçamento para nova edição | sem soma | — | — |
| `fair_reinforce`, `fair_return` | `20261005001300_fairs.sql:660`, `:695` | **só quantidades** de reserva de estoque | sem risco monetário (L14/F3 incluiu por engano) | — | — |

### 2.5 Despesas, compras e painel

Lado fornecedor: não é afetado pela trava (que só controla `orders/receivables/payments`). Risco real só quando houver fatura de fornecedor em outra moeda (Gelato pode faturar em USD/EUR `[confirmar]`).

| Objeto | Arquivo:linha | O que agrega | Risco | Correção | Lote |
|---|---|---|---|---|---|
| `expense_overview` | `20261016000300_expense_supplier_link.sql:15` | pago por despesa | por despesa coerente; sem moeda | regra "despesa sempre na base" documentada; conversão registrada se a fatura vier em outra moeda (D-FX) | L53 |
| `confirm_expense` | `20261005001100_costs.sql:557` (`:572`) | alocações = valor da despesa | coerente (mesma despesa) | — | — |
| `pay_expense` | `20261016000200_expense_installments.sql:163` (`:214`) | líquido pago | coerente (mesma despesa) | — | — |
| `expense_installment_status` | `20261016000200_expense_installments.sql:28` | parcelas de despesa | coerente | — | — |
| `purchase_overview` | `20261005002100_purchases.sql:263` | total da compra (linhas + frete) | coerente por compra; sem moeda | idem despesas | L53 |
| `purchase_to_expense` | `20261005002100_purchases.sql:625` (`:651-661`) | compra vira despesa | coerente | — | — |
| `cancel_purchase` | `20261005002100_purchases.sql:423` (`:443`) | **só quantidades** | sem risco | — | — |
| `dashboard_week` | `20261005002100_purchases.sql:929` | lista parcelas a vencer (sem valor) | sem soma hoje; se ganhar valor, exige moeda | X se exibir valor | — |
| `dashboard_attention` / `dashboard_pipeline` | `20261005002100_purchases.sql:876`; `20261005001800_dashboard.sql:165` | contagens | sem risco | — | — |
| `report_overview.supplierNetCents`, `report_cashflow.supplier_net_cents` | ver §2.3 | pagamentos a fornecedores | comparados a recebimentos de clientes | ver §2.3 | L53-b |

## 3. Inventário: TypeScript e interface

| Ponto | Arquivo:linha | O que faz | Risco | Correção | Lote |
|---|---|---|---|---|---|
| `CURRENCY = "EUR"`, `formatMoney(cents)` | `src/lib/shared/format.ts:3`, `:11`, `:32` | formata todo dinheiro do ERP, PDV, CMS e portal como € | qualquer valor não-EUR exibido com € (≈ 77 chamadas em rotas e componentes) | `formatMoney(cents, currency)` obrigatório, reaproveitando `formatMoneyIn` (`src/lib/erp/markets/pricing-view.ts:17`) movido para `shared`; o servidor passa a devolver `currency` | L27 (tipos/servidor) + L53-b (telas) |
| `parseEurosToCents`, `centsToEurosInput`, `maskMoney` | `src/lib/shared/format.ts:34-48` | entrada de valores | nomes e máscara presumem EUR e 2 casas | aceitável enquanto a entrada manual for só na base; renomear quando houver entrada em outra moeda | L53-b |
| Portal do cliente | `src/routes/(erp)/o.$token.tsx:234`, `:246` | total do pedido/orçamento ao cliente | **cliente vê €** em pedido de outra moeda | usar a moeda do snapshot/pedido | L27 |
| Eixo de gráficos | `src/components/erp/reports/charts.tsx:31` | `"… €"` literal | rótulo errado | moeda do relatório | L53-b |
| Rótulos "€" | `src/components/erp/payments/payment-lines.tsx:88`; `src/components/erp/sales/sale-cart-panel.tsx:47`; `src/components/pdv/sell/pos-cart-panel.tsx:140`; `src/lib/shared/auth/errors.ts:132` | campos de valor e desconto | correto enquanto PDV/venda direta forem base; Pagamentos precisa da moeda do recebível | moeda do recebível em `payment-lines` | L23/L27 |
| Soma por cliente | `src/lib/erp/sales/sales.functions.ts:139-141` | `netCents` do histórico do cliente | cliente com compras em 2 moedas recebe um número misto | G por moeda ou R | L53-b |
| Total por pedido na lista | `src/lib/erp/orders/orders.functions.ts:200` | total de linhas | coerente por pedido; exibido com € | X | L27 |
| Participação por canal | `src/components/erp/reports/tables-tab-channels-tab.tsx:51` | % sobre a soma dos canais | depende de `report_channels` | segue §2.3 | L53-b |
| Orçamento de feira | `src/components/erp/fairs/fair-budget.tsx:27` | soma do orçamento | base | — | — |
| Carrinhos | `src/lib/erp/sales/cart.ts:31`; `src/components/pdv/sell/pos-sell-draft.ts:71`; `pos-order-dialog.tsx:48`, `:114` | subtotal no cliente (o servidor recalcula) | base | — | — |

**Não verificado (falta de tempo):** leitura linha a linha das ~77 chamadas a `formatMoney` em `src/routes/admin/_app` e `src/components/erp/**` (contadas por grep, não abertas); `src/lib/erp/reports/**` e `src/lib/erp/dashboard/**` (camada TS dos relatórios); `notify_scan_orders`, `notify_scan_fairs`, `notify_scan_pos` (grep não achou "€" nem soma de centavos, mas não foram lidas inteiras); `pos_create_order`, `void_sale`, `refresh_sale_costs`, `add_cost_entry`, `expense_set_allocations`, `save_purchase`, `receive_purchase`; CMS `components/cms/showcase` (1 uso de `formatMoney`, provavelmente preço de vitrine).

## 4. F1: duas opções

Problema (L14/F1): `orders_generate_sale` (`20261005001300_fairs.sql:800-803`, `:831`) liga o recebível do pedido, que pode estar em GBP, a uma venda sem moeda. Vendas sem pedido (direta, PDV, feira) criam recebível EUR por default.

| | Opção A: `sales.currency` | Opção B: restrição EUR ao recebível sem pedido |
|---|---|---|
| O que é | `sales.currency char(3) not null default 'EUR'` com FK para `currencies`, imutável, mesma trava `currency_not_released`; gatilho: venda com `order_id` = `orders.currency`; recebível e venda com a mesma moeda no insert e no `update of sale_id`; `orders_generate_sale` copia `new.currency`; `sale_returns`/`sale_item_costs` herdam pela venda | CHECK/gatilho: `receivables.order_id is null` ⇒ `currency = money_base_currency()` |
| Fecha o F1? | **Sim.** Todo agregado passa a ter `s.currency` para agrupar ou filtrar | **Não por inteiro.** O caso do F1 é recebível **com** pedido ligado a venda; B só cobre recebíveis sem pedido. Para fechar, seria preciso ainda impedir que pedido não-EUR gere venda (bloqueia a loja) ou derivar a moeda da venda por `join` com `orders` em cada consulta (frágil, fácil de esquecer) |
| Custo | 1 migração + recriar `orders_generate_sale` (já previsto no L27, que relê as últimas definições); `create_sale`/`pos_create_sale` continuam válidos pelo default | 1 CHECK; nenhuma recriação |
| Valor hoje | nenhum risco novo com a trava desligada | **nulo**: com a trava desligada tudo já é EUR |

**Recomendação: Opção A no L27**, junto da propagação de moeda (F2), mais a restrição B só para o PDV e feiras (vendas com `pos_session_id` ou `fair_id` = moeda base), porque a gaveta e a feira são físicas e em EUR. A Opção B sozinha só faz sentido se o dono decidir que a loja será **sempre** EUR; nesse caso a trava fica desligada para sempre e nada além do L14 é necessário. **Decisão do dono do produto** (pergunta já registrada no L14).

## 5. Decisão pendente ligada a este lote (D-FX)

Margem e resultado de venda em moeda diferente do custo (custos, despesas e compras em EUR) não podem ser calculados sem conversão, e DI-4 diz "sem conversão de câmbio". Opções para o dono e o contador: (a) margem de venda não-base fica "não comparável" (null) nos relatórios; (b) taxa de câmbio registrada no momento do recebimento (ex.: a do Stripe no `balance_transaction`) e margem calculada em EUR com essa taxa; (c) custo de POD lançado na moeda do mercado e margem por moeda. Não inventar regra: **pendente**. Decisões de 2026-12-06 em `market-restructure.md`: D6 (piso de margem não-EUR = 10 EUR convertidos à taxa de referência), D8 (taxa de referência por feed público diário, arredondar para cima a .90) e D15 (moeda escolhida pelo cliente, qualquer moeda em qualquer país, preços fixos por moeda). A regra contábil (D10) segue pendente.

## 6. Condição de liberação de `multi_currency_ready`

A trava só pode passar a `true` (por migração explícita, nunca por UI) quando **todas** forem verdadeiras:

1. F1 resolvido: Opção A aplicada (ou decisão formal de loja só em EUR, e então a trava nunca liga).
2. F2 resolvido: `receivable_create`, `orders_receivable`, `orders_generate_sale`, `payments_record`, `refund_payment`, `reverse_payment` e os escritores do gateway (L19/L20) usam a moeda do pai.
3. Toda linha das §2 e §3 marcada com G, R, B ou X tem a correção aplicada: nenhuma soma cruza moedas; relatórios filtram ou agrupam por moeda; PDV e feiras restritos à base.
4. Interface: nenhum `formatMoney` sem moeda em valor que venha de `orders/receivables/payments/sales`; rótulos "€" literais revistos; portal e `send_order_quote` com moeda no snapshot; `notify_scan_payments` sem "€" fixo.
5. D-FX decidida e implementada em `sale_margin`, `report_overview`, `report_fairs` e `fair_balance`.
6. Itens "não verificado" da §3 lidos e classificados.
7. Testes SQL com duas moedas para cada agregado (incluindo o L14.sql e os testes do L27) **executados em banco** e verdes; não basta leitura.
8. Revisão independente FA + DI aprovando, registrada no L64 (gate G-FIN), e um segundo mercado com moeda ativa em `currencies` com `active = true`.

## 7. Novo lote proposto

`L53-b` (nome provisório, a criar pela sessão principal): relatórios, painel, margem e telas multi-moeda (linhas "L53-b" acima). Depende de L27 e de D-FX; precede a liberação da trava. Não é necessário para o piloto em EUR (DI-4).

## 8. Complemento da revisão (DI, 2026-11-27)

Revisão independente pelo `data-integrity-auditor`, somente leitura das últimas definições (grep por `create [or replace] (function|view)` em todas as migrações, incluindo `20261201*`). Relatório completo: [ecommerce-L15-integridade.md](../auditorias/ecommerce-L15-integridade.md).

### 8.1 Itens antes "não verificado" (SQL)

| Objeto | Arquivo:linha (última def.) | Soma dinheiro? | Assume EUR? | Classificação | Lote |
|---|---|---|---|---|---|
| `notify_scan_orders` | `20261005000800_orders.sql:811` | não (só prazo/datas) | não | sem risco | — |
| `notify_scan_fairs` | `20261005001400_fairs_fixes.sql:121` | não (datas, lista de embalagem) | não | sem risco | — |
| `notify_scan_pos` | `20261010000100_pos_audit.sql:40` | não (sessão aberta > 24 h) | não | sem risco | — |
| `notify_scan_supply` (não listado antes) | `20261005002100_purchases.sql:782` | não | não | sem risco | — |
| `notify_scan_calendar` (não listado antes) | `20261005002200_calendar.sql:248` | não | não | sem risco | — |
| `pos_create_order` | `20261007000400_pos_orders.sql:88` | soma o sinal (`:129-131`) de `p_payments` | S: `create_order` sem moeda → EUR; `register_payments` herda do recebível | coerente com B (PDV = base); precisa do gatilho B para pedidos com `pos_order_deposits` | L27 |
| `void_sale` | `20261005001000_sales.sql:332` | não; zera o devido via `receivable_set_due(…, 0, …)` | não | sem risco (escopo de um recebível) | — |
| `refresh_sale_costs` | `20261005001100_costs.sql:420` | recalcula custo da linha a partir de `order_item_costs_calc` | S (custo EUR) | mesmo problema de `sale_cost_snapshot`: custo EUR gravado contra venda possivelmente não-EUR | L53-b (D-FX) |
| `add_cost_entry` | `20261005001100_costs.sql:361` | grava `production_cost_entries.amount_cents` sem moeda | S | custo manual (ex.: fatura Gelato em USD) entra como EUR sem conversão registrada | L53 (regra "custo na base") + D-FX |
| `expense_set_allocations` | `20261005001300_fairs.sql:1143` | soma alocações = valor da despesa (`:1181`, `:1187`) | S | coerente dentro da despesa; mas aloca custo EUR a `order_id`/`sale_id`/`fair_id`, que alimenta `order_item_costs_calc`, `fair_balance` e `report_overview` de pedidos/vendas possivelmente não-EUR | L53 + L53-b (D-FX) |
| `save_purchase` | `20261005002100_purchases.sql:288` | grava preços/frete sem moeda; não soma | S | coerente (fornecedor na base) | L53 |
| `receive_purchase` | `20261005002100_purchases.sql:460` | não soma; atualiza `supplier_items.last_price_cents` (`:541-543`) | S | preço de fornecedor sem moeda; risco só com fornecedor estrangeiro | L53 |
| `dashboard_start` (não listado antes) | `20261005001800_dashboard.sql:197` | não (só existência) | não | sem risco | — |
| `dashboard_attention` / `dashboard_week` | `20261005002100_purchases.sql:876` / `:929` | não (contagens `:896-897`; comparação `paid < amount` por parcela `:973`) | não | confirmado sem soma | — |

### 8.2 TypeScript (antes "não verificado")

| Ponto | Classificação |
|---|---|
| `src/lib/erp/reports/**` (`reports.functions.ts`, `format.ts`, `types.ts`) | **não verificado linha a linha** (limite de turnos). Os tipos repassam o JSON de `report_*` sem moeda; correção segue a §2.3 (L53-b). |
| `src/lib/erp/dashboard/**` | **não verificado linha a linha**; as RPCs que consome não somam dinheiro (8.1), exceto o que `components/erp/dashboard/money-summary.tsx` e `top-items.tsx` exibem (usam `formatMoney`, origem provável `report_*`): L53-b. |
| CMS `components/cms/showcase/showcase-parts.tsx:226` e `routes/admin/_app/(cms)/site/catalog/products/$productId.tsx:403`, `:411` | não soma; exibe "desde X" (preço de vitrine/publicado). Assume EUR. Hoje correto (site em EUR); quando houver preço por mercado, usar `formatMoneyIn` com a moeda do mercado. Lote: L27/L29 (site), não L53-b. |
| `formatMoney` | **198 chamadas** (sem contar imports) em 64 arquivos, não ~77. Amostra classificada abaixo. |

Amostra de `formatMoney` (por arquivo, classificação por origem do valor): **base, sem risco** (custo/fornecedor/PDV): `components/erp/costs/*`, `components/erp/purchases/*`, `components/erp/suppliers/supplier-items-section.tsx`, `components/pdv/sell/*`, `routes/admin/_app/(pdv)/pos/*`, `components/erp/fairs/fair-budget.tsx`; **valor de `orders/receivables/payments/sales`, precisa de moeda** (L27 tipos + L53-b telas): `components/erp/orders/*` (incl. `portal-quote.tsx`, `order-quote-panel.tsx`), `components/erp/payments/*`, `components/erp/sales/sale-columns.tsx`, `sale-lines.tsx`, `routes/(erp)/o.$token.tsx`, `routes/admin/_app/(erp)/{orders,sales,customers}/*`, `lib/erp/orders/order-pdf.ts` (PDF ao cliente: **L27**, mesmo nível do portal); **agregado de relatório** (L53-b): `components/erp/reports/*`, `components/erp/dashboard/*`, `components/erp/fairs/fair-balance-panel.tsx`; **já com moeda** (`formatMoneyIn`, 14 chamadas): `components/erp/catalog/variant-market-*`, `variant-pod-*`, `lib/erp/markets/pricing-view.ts`. Os arquivos de catálogo que ainda chamam `formatMoney` (`product-columns.tsx`, `variant-columns.tsx`, `variant-change-history.tsx`) mostram preço base: sem risco. Classificação por arquivo, não por chamada (as 198 chamadas não foram abertas uma a uma).

### 8.3 Correções à tabela original

- `close_fair_balance` (`20261005001300_fairs.sql:363`): não "copia orçamento"; fecha o balanço (`balance_closed_at`). Continua sem soma.
- `create_order`: a função começa em `20261005000800_orders.sql:239` (o insert está em `:259`).
- §3, "≈ 77 chamadas": são 198.
- `multi_currency_ready` também libera a ativação de mercado (`20261108000300_pricing_gates.sql:150-151`) e de preço (`20261108000100_market_pricing.sql:697-699`) quando há mais de uma moeda ativa: liberar a trava afeta o catálogo de mercados, não só `orders/receivables/payments`.
- Nenhuma função ou UI escreve `market_settings` (só leitura por RLS, sem RPC): a trava só muda por migração/service role, como a §6 exige.
