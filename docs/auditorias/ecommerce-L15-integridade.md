# L15: revisão de integridade da auditoria de agregados

Data: 2026-11-27. Revisor: `data-integrity-auditor`. Somente leitura de código e migrações; nada executado em banco. Objeto: [ecommerce-auditoria-agregados.md](../espacos/ecommerce-auditoria-agregados.md).

## Veredito

**APROVADO COM RESSALVAS.** O inventário está correto no essencial: nenhum agregado está errado hoje (trava desligada, tudo EUR), e as correções propostas (A + B para PDV/feira, R/G nos relatórios, D-FX pendente) são coerentes. Ressalvas: contagem de `formatMoney` subestimada (198, não 77), um item descrito errado (`close_fair_balance`), caminhos de custo (`add_cost_entry`, `expense_set_allocations`, `refresh_sale_costs`) que alimentam a margem sem moeda e não estavam listados, e a trava também afeta mercados e preços. Nenhuma ressalva é bloqueante para o piloto em EUR.

## 1. Itens "não verificado"

Classificados na §8 do documento auditado ("Complemento da revisão"). Resumo:

- Sem soma de dinheiro: `notify_scan_orders`, `notify_scan_fairs`, `notify_scan_pos`, e também `notify_scan_supply`, `notify_scan_calendar`, `dashboard_start` (não listados antes), `void_sale`.
- Somam ou gravam dinheiro assumindo EUR: `pos_create_order` (PDV, coberto pela restrição B), `refresh_sale_costs`, `add_cost_entry`, `expense_set_allocations` (custo EUR que vai para a margem: D-FX), `save_purchase` e `receive_purchase` (fornecedor na base).
- CMS: preço "desde X" na vitrine assume EUR, sem soma. Correção no lote do site, não no L53-b.
- `formatMoney`: 198 chamadas em 64 arquivos, classificadas por arquivo (§8.2).
- **Ainda não verificado:** `src/lib/erp/reports/**` e `src/lib/erp/dashboard/**` linha a linha, e as 198 chamadas uma a uma (limite de turnos).

## 2. Amostra de 8 linhas da tabela contra o código

| Linha | Citação | Resultado |
|---|---|---|
| `orders_generate_sale` | `20261005001300_fairs.sql:785`, `:800-803`, `:828`, `:831` | correto, última definição |
| `notify_scan_payments` | `20261005000900_payments.sql:427`, "€" em `:447` | correto (`' € com vencimento'`) |
| `send_order_quote` | `20261012000600_order_quotes.sql:61`, `:98`, `:101-113` | correto; o snapshot não tem moeda |
| `create_sale` | `20261005001300_fairs.sql:843`, `receivable_create` `:1017` | correto; a definição de `sales.sql:165` foi substituída |
| `pos_close_session` | `20261007000100_pos.sql:236`, `:256` | correto (`abs(diff) > 200`) |
| `fair_balance` | `20261005001400_fairs_fixes.sql:7`, somas `:37-93` | correto, última definição |
| `sale_margin` / `order_item_costs*` | `20261005001100_costs.sql:260`, `:159`, `:206`, `:215` | correto, sem redefinição posterior |
| `close_fair_balance` | `20261005001300_fairs.sql:363` | linha correta, **descrição errada** (fecha o balanço, não copia orçamento) |

Também conferidos sem divergência: `order_totals`, `installment_calc`, `receivable_balances`, `receivable_overview`, `payments_record`/`refund_payment`/`reverse_payment`, `report_*` (início de cada função), `report_fairs` (`fairs.sql:1194`), `pos_session_totals` (`20261007000400_pos_orders.sql:26`), `expense_overview` (`20261016000300:15`), `pay_expense` (`20261016000200:163`), `dashboard_week`/`dashboard_attention` (`purchases.sql:929`/`:876`), `create_order` (começa em `:239`, insert em `:259`).

## 3. F1 (opção A) e condição de liberação

**Opção A: concordo.** Só ela dá a cada venda uma moeda própria, imutável e verificável no banco. A opção B não cobre o caso do F1 (recebível com pedido ligado a uma venda). Pontos para o L27:

1. O gatilho de coerência precisa cobrir as três direções: venda com `order_id` deve ter `currency = orders.currency`; `receivables.sale_id` deve ter `receivables.currency = sales.currency` no insert e no `update of sale_id` (`fairs.sql:831`); `sale_returns.credit_cents` herda a moeda da venda e não tem coluna própria.
2. B para PDV e feira como gatilho em `sales` e `orders` (com `pos_session_id`, `fair_id` ou linha em `pos_order_deposits`), não como CHECK, porque depende de outra tabela.
3. O `rid` nulo em `orders_generate_sale` (`:828`) chama `receivable_create` sem moeda. Na Opção A, `receivable_create` precisa de `p_currency` explícito, sem default silencioso.
4. Custos: com `add_cost_entry`, `expense_set_allocations` e `refresh_sale_costs` sem moeda, a Opção A não resolve a margem. Isso continua com D-FX. Observação útil para D-FX: o módulo de preços de mercado já calcula a margem **na moeda do mercado** e rejeita cotação POD em outra moeda (`20261108000100_market_pricing.sql:330-334`). A opção (c) do D-FX é a mais coerente com o que já existe.

**Condição de liberação de `multi_currency_ready`: correta, com acréscimos:**

- (a) A trava também libera a ativação de mercado (`pricing_gates.sql:150-151`) e de preço (`market_pricing.sql:697-699`) quando há mais de uma moeda ativa. Ativar a segunda moeda **antes** da trava bloqueia a ativação de **todos** os mercados. A migração de liberação deve ativar a moeda e virar a trava juntas, com o L15 fechado.
- (b) Os caminhos de custo da §8.1 (`add_cost_entry`, `expense_set_allocations`, `refresh_sale_costs`, `receive_purchase`) têm de estar cobertos pela regra "custo na base com conversão registrada" ou pela D-FX.
- (c) PDF do pedido (`src/lib/erp/orders/order-pdf.ts`) com a mesma exigência do portal (moeda do pedido).
- (d) O item 6 da §6 ("não verificados lidos") só fica cumprido após a leitura linha a linha de `src/lib/erp/reports/**` e `src/lib/erp/dashboard/**`, que ainda não foi feita.
- Confirmado: nenhuma RPC nem UI escreve `market_settings` (só RLS de leitura). A trava só muda por migração, como exigido.

## 4. Lote L53-b

Faz sentido como lote separado. O L53 (painéis M3 a M5, divergência de custo) trata custo e operação da loja; o L53-b trata a correção multi-moeda de relatórios, margem e telas. Este depende de L27 (`sales.currency`, moeda nos tipos) e de D-FX (regra de margem), e não é necessário para o piloto em EUR. Proposta: lote crítico (C, TD), revisão CR + FA + DI, incluindo os testes SQL com duas moedas exigidos no item 7 da §6.

Incluído em [ecommerce-execucao.md](../espacos/ecommerce-execucao.md): linha nova após o L53 na tabela da Onda 1/F6, ordem `L53 (→ L53-b, se D-FX decidida e multi-moeda aprovada) → L54`, lista de lotes críticos e nota nos totais (condicional, fora dos 65).

## 5. Riscos restantes

- SQL de dinheiro nunca executado em banco: tudo acima vem de leitura.
- `src/lib/erp/reports/**` e `dashboard/**` não lidos linha a linha.
- D-FX e a decisão "loja só em EUR" seguem com o dono do produto e o contador.
