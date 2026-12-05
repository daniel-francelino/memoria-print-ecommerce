# Auditoria financeira independente: lote L14 (moeda em dinheiro)

Data: 2026-11-27. Somente leitura. **SQL não executado** (nem migração nem `supabase/tests/L14.sql`): tudo abaixo é análise por leitura.

Escopo: `supabase/migrations/20261201000100_money_currency.sql`, `supabase/tests/L14.sql`, edições L14 em `src/lib/shared/supabase/database.types.ts`, `src/lib/shared/auth/errors.ts`, `src/lib/erp/payments/types.ts`.

## Veredito

**Aprovado com ressalvas para o fluxo atual (só EUR).** Nenhum achado bloqueante enquanto `market_settings.multi_currency_ready = false`. A trava **não pode** ser ligada antes de resolver F1, F2 e F3.

## O que foi confirmado

| Item | Evidência | Resultado |
|---|---|---|
| `currency char(3) not null default 'EUR'` com FK `on delete restrict` em `orders`, `receivables`, `payments` | migração:18-23 | OK. Default constante: sem reescrita de tabela, linhas existentes ficam EUR |
| Trava: moeda diferente da base só com `multi_currency_ready` e moeda ativa | migração:48-57, gatilhos :91-105 | OK. `security definer` lê `market_settings` sem depender de RLS; sem linha → `coalesce false` → fecha |
| Nada liga a trava | grep `update public.market_settings` nas migrações: nenhuma; só testes | OK |
| Pagamento = moeda do recebível; recebível com pedido = moeda do pedido | migração:59-83 | OK no insert; ordem dos gatilhos por nome (`a_guard` antes de `b_match`) correta |
| Imutabilidade da moeda | orders/receivables migração:107-114; payments já imutável (`20261005000900_payments.sql:86-88`) | OK. Moeda dos pais é imutável, então a checagem sem lock não tem corrida |
| Truncate | `revoke` migração:120; gatilho em `payments` :116-118 | OK. Truncate em cascata de `orders`/`receivables` inclui `payments` e cai no gatilho |
| `source/provider/external_ref/method_detail` | migração:24-39 | OK. Índice único parcial `(provider, external_ref)` serve para idempotência do gateway |
| Escritores existentes | os únicos inserts: `create_order` (`20261005000800_orders.sql:259`), `receivable_create` (`20261005000900_payments.sql:154`), `payments_record` (:260), `refund_payment` (:344), `reverse_payment` (:379) | Todos omitem a coluna → EUR → trava passa, match passa. **Corretos em EUR**, sem mudança de saldo (`receivable_due/received` não tocados) |
| Serialização de linha inteira (`to_jsonb(o)`, `select *`) das três tabelas | grep sem ocorrências | Coluna nova não vaza nem quebra contrato |
| `errors.ts` | errors.ts:352-357 | Nenhuma chave anterior é substring dos códigos novos; `price_currency_mismatch` (:330) não colide |
| `PaymentSource` | payments/types.ts | Coincide com o CHECK `('manual','gateway')` |

## Achados

| ID | Severidade | Achado | Evidência | Recomendação |
|---|---|---|---|---|
| F1 | **Média** (Alta no dia de liberar a trava) | **Recebível só de venda e `sales` sem moeda.** `receivables_currency_match` ignora recebíveis sem `order_id`; `sales` não tem moeda. Pedido concluído liga o recebível (que pode ser GBP) a uma venda sem moeda, e `sale_totals`, `report_*`, `sale_margin` somam `total_cents` como se fosse EUR. Venda direta/PDV/feira cria recebível EUR por default, sem verificação | migração:64; `20261005001300_fairs.sql:800-833`; `20261005001000_sales.sql:37-59`; criação só por venda em `sales.sql:306`, `fairs.sql:1017` | Hoje neutralizado pela trava (tudo EUR). Antes da liberação: `sales.currency` (default EUR, imutável, com a mesma trava) e checagem recebível↔venda também no `update` de `sale_id`; ou CHECK provisório "recebível sem pedido = moeda base". **Decisão do dono** |
| F2 | Média (só com a trava liberada) | Os escritores não propagam a moeda: com pedido não EUR, confirmar (`orders_receivable` → `receivable_create`) e concluir (`orders_generate_sale` quando `rid` é nulo) falham com `currency_mismatch`; `payments_record`/`refund_payment`/`reverse_payment` também falham num recebível não EUR. Falha fechada (não corrompe), mas bloqueia a operação | `payments.sql:154, 260, 344, 379, 401`; `fairs.sql:828`; o próprio teste prova em `L14.sql:120-122` | Já previsto para L27 no progresso. `reverse_payment` deve copiar `orig.currency`; refund/receipt devem usar a moeda do recebível |
| F3 | Média | A lista do L15 (`docs/espacos/ecommerce-execucao.md:124`) não cobre todos os pontos que somam centavos sem moeda | grep `sum(...cents)`: `20261005001200_reports.sql` (report_lines, report_sales_base, report_overview, report_series, report_top_items, report_channels, report_fairs, report_cashflow); `20261005001100_costs.sql` (expense_overview, order_item_costs_calc, order_cost_summary, sale_margin, confirm_expense, pay_expense); `sales.sql` (sale_totals, create_sale, register_sale_return); `fairs.sql` / `20261005001400_fairs_fixes.sql` (fair_balance, fair_reinforce, fair_return, report_fairs); **PDV** `20261007000100_pos.sql` (pos_session_totals, pos_sessions_list), `20261007000300_pos_sales.sql` (pos_session_sales), `20261007000400_pos_orders.sql` (pos_session_totals), `20261010000100_pos_audit.sql` (pos_sessions_page); `payments.sql:93-127` (installment_calc, receivable_balances, sem coluna de moeda); `payments.sql:447` (`notify_scan_payments` com "€" fixo); `20261012000600_order_quotes.sql` (send_order_quote); `20261005002100_purchases.sql` (purchase_overview, purchase_to_expense, cancel_purchase, dashboard_week); `src/lib/shared/format.ts:3` (`CURRENCY = "EUR"` fixo na UI) | Incluir explicitamente PDV, feiras, compras/despesas, notificações, `receivable_balances` e a formatação na UI no escopo do L15 |
| F4 | Baixa | Checagem de moeda do recebível só no insert; `update` de `order_id` não é verificado | migração:97-99 | Nenhum caminho atual altera `order_id` (só `sale_id`: `sales.sql:494`, `fairs.sql:831`) e RLS não dá escrita a clientes. Defesa em profundidade: gatilho `before update of order_id, sale_id` |
| F5 | Baixa | `revoke truncate` não inclui `service_role` (cliente de serviço do L16) | migração:120 | Protegido transitivamente pelo gatilho de `payments`. Declarar ou revogar também |
| F6 | Baixa | A trava aceita EUR mesmo com `currencies.EUR.active = false`; a moeda base está repetida em 3 lugares (defaults literais, função, UI) | migração:19-23, 43, 51; `format.ts:3` | Usar `money_base_currency()` nos defaults numa futura migração ou documentar a fonte única |
| F7 | Baixa | Lacunas no teste: `L14.sql:88` espera o texto genérico "violates check constraint" (CHECKs avaliados em ordem alfabética: dispara `payments_origin_check` antes de `payments_source_check`, então não prova este); `:153-157` varre só 5 funções; `refund_payment`, `reverse_payment` e `create_order` não exercitados (exigem `has_action`); recebível só de venda em moeda não base após a liberação não testado (F1) | `L14.sql` | Reforçar no L15/L27 |
| F8 | Info | `money_base_currency` não está em `database.types.ts` (Functions) apesar de `grant execute` (migração:123); CHECKs `payments_source_check`, `payments_provider_check`, `payments_external_ref_check`, `payments_method_detail_check` sem mensagem em `errors.ts` (caem no texto genérico) | migração:24-31 | Reconciliar no L64 / acrescentar mensagens se a UI puder disparar |

## O L14.sql falha quando deve? (por leitura)

Sim, para cada regra nova há uma asserção que quebra se a regra sumir: sem o gatilho de trava → `:64`, `:66` (a FK de `sale_id` daria outro erro, que `expect` relança), `:69`; sem match → `:118`, `:122`, `:125`; sem imutável → `:131-133`; sem CHECK de origem → `:76-85`; sem índice único → `:101`; sem gatilho de truncate → `:146`; sem `revoke` → `:148-150` (o erro passaria a ser `payments_immutable`, diferente de `permission denied`). O marcador final (`:163-165`) desfaz tudo e relança erros reais. Ressalvas: F7, e a execução em banco continua pendente.

## Questão para o dono do produto

Recebíveis só de venda (PDV, feira, venda direta) e a tabela `sales` não têm moeda. Antes de ligar `multi_currency_ready`: (a) `sales` ganha `currency` com as mesmas regras, ou (b) recebível sem pedido fica restrito à moeda base por CHECK? Sem uma das duas, relatórios e margem misturam moedas.
