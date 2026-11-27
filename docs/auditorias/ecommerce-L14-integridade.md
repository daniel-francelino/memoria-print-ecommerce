# Auditoria de integridade — Lote L14 (moeda e origem em dinheiro)

- Data: 2026-11-27
- Auditor: data-integrity-auditor (revisão independente, somente leitura)
- Escopo: `supabase/migrations/20261201000100_money_currency.sql`, `supabase/tests/L14.sql`
- Método: leitura do SQL contra as definições anteriores (`20261005000800_orders.sql`, `20261005000900_payments.sql`, `20261005001000_sales.sql`, `20261105000100_markets.sql`). **SQL não executado** (sem banco); toda conclusão abaixo vem da leitura e da semântica documentada do PostgreSQL.

## Veredito

**Aprovado, sem achados bloqueantes.** A migração mantém os fluxos atuais intactos (tudo `EUR`/`manual`), a trava `multi_currency_ready` é respeitada e nenhuma função do lote a liga. Os testes SQL falham de verdade quando devem (traçado caso a caso abaixo). Há riscos baixos e lacunas de teste a tratar antes do L18 e antes de o dono ligar a flag.

## 1. Ordem e dependências

| Ponto | Evidência | Resultado |
|---|---|---|
| `currencies` e `market_settings` existem antes | `20261105000100_markets.sql:1`, `:10`; seed `EUR` ativo `:340-344`, flag `false` `:346` | OK |
| L14 ordena depois de todas as migrações atuais | último anterior `20261109000200_shop_quote_gates.sql` | OK |
| `payments_immutable()` existe antes do trigger de truncate | `20261005000900_payments.sql:80-88`; uso em `20261201000100_money_currency.sql:116-118` | OK |
| Nome com data futura (`20261201`, hoje 2026-11-27) | `20261201000100_money_currency.sql` | Info: qualquer migração nova datada entre 2026-11-28 e 2026-12-01 ordenaria **antes** do L14 num banco novo e fora de ordem num banco já migrado. Manter numeração estritamente crescente a partir de `20261201000100`. |

## 2. Backfill e interação com `payments_immutable`

- `ADD COLUMN ... NOT NULL DEFAULT 'EUR'` (`:18-23`) e `DEFAULT 'manual'` (`:24`) são defaults constantes: valor rápido sem reescrita. Os `CHECK` e `REFERENCES` das colunas novas exigem **varredura** de validação (não reescrita): todas as linhas existentes ficam `EUR`/`manual`/`NULL`, logo passam. `payments_origin_check` (`:33-36`) também valida as linhas existentes como `manual` com `provider`/`external_ref` nulos: passa.
- `ALTER TABLE` não dispara gatilhos de linha: `payments_immutable_trg` (`20261005000900_payments.sql:86-88`, `before update or delete`) não é acionado pelo backfill. Correto.
- Moeda de `payments` imutável por `payments_immutable_trg` (qualquer `UPDATE`); `orders`/`receivables` por gatilhos com `WHEN (old.currency is distinct from new.currency)` (`:107-114`), o que permite `UPDATE` que mantém a moeda (necessário para os fluxos atuais). Correto.

## 3. Gatilhos, `WHEN`, `security definer`, grants

- Ordem dos `before insert` (alfabética por nome): `*_a_currency_guard_trg` antes de `*_b_currency_match_trg` (`:94-105`). Garante `currency_not_released` antes de `currency_mismatch`; o teste `L14.sql:67-69` depende disso e está coerente.
- `money_currency_guard` (`:48-57`): `security definer set search_path = public`, todas as referências qualificadas com `public.`; ausência de linha em `market_settings` ou moeda inexistente resulta em bloqueio (fail-closed via `coalesce(..., false)`). OK.
- `security definer` nos gatilhos é necessário só se um papel sujeito a RLS inserir diretamente (as políticas de leitura exigem `markets.view`, `markets.sql:320-321`); inofensivo.
- `revoke all on function` das funções de gatilho (`:124-127`) é cosmético (funções de gatilho não podem ser chamadas diretamente); `money_base_currency` exposto a `authenticated` (`:123`) é inofensivo (constante).
- `payments_no_truncate_trg` (`:116-118`) é `for each statement` e reutiliza `payments_immutable()` (não usa `NEW`/`OLD`): válido.

## 4. Índice único parcial e `payments_origin_check`

- `payments_provider_ref_uniq (provider, external_ref) where external_ref is not null` (`:38-39`) combinado com `payments_origin_check` (`:34-36`): `gateway` exige ambos não nulos, `manual` exige ambos nulos. Linhas manuais nunca colidem; linhas de gateway são únicas por par. Correto.
- Consumidor futuro (L18): `ON CONFLICT` precisa repetir o predicado (`on conflict (provider, external_ref) where external_ref is not null`) para inferir o índice parcial.

## 5. Concorrência

- A consulta de moeda do pai (`:65`, `:78`) é feita sem trava, mas a moeda do pai é **imutável** (`:107-114`) e `receivables.order_id` nunca é atualizado por função existente (só `sale_id`, `sales.sql:494`, `fairs.sql:831`). Não há corrida de alteração.
- Risco residual (Baixo, R1): quando o pai não é visível (`c is null`, `:66`, `:79`) o gatilho deixa passar e delega à FK. Se o pai estiver sendo inserido por outra transação ainda não confirmada, a verificação de FK espera e depois aceita, e a moeda nunca foi comparada. Exige conhecer o `uuid` de um pai não confirmado; improvável nos fluxos atuais, possível em webhooks concorrentes do L18+.

## 6. Truncate

- `revoke truncate` para `public, anon, authenticated` (`:120`) e gatilho `before truncate` em `payments` (`:116-118`).
- `service_role` mantém `TRUNCATE` (privilégio padrão do Supabase), mas: `truncate receivables`/`orders` exige `CASCADE` por FK (`payments.receivable_id`, `receivables.order_id`), e o `CASCADE` inclui `payments`, cujo `BEFORE TRUNCATE` aborta tudo. Cadeia protegida.
- Fora do lote (Baixo, R2): `receivable_adjustments` e `payment_installments` (definem o valor devido e o plano, `payments.sql:33-53`) continuam truncáveis por `authenticated`/`service_role` (nenhum `revoke truncate` no repositório além de `markets`, `pod_links`, `print_files` e L14). O PostgREST não emite `TRUNCATE`, logo só é explorável com conexão SQL direta.

## 7. Achados

| ID | Severidade | Evidência | Achado | Recomendação |
|---|---|---|---|---|
| R1 | Baixo | `20261201000100_money_currency.sql:64-69`, `:78-82` | Pai invisível (`c is null`) passa sem comparar moeda; corrida com pai não confirmado. | Em nova migração: em `payments_currency_match` levantar `receivable_not_found` quando `c is null` (`receivable_id` é `NOT NULL`); idem em `receivables_currency_match` quando `order_id` não é nulo. |
| R2 | Baixo | `20261005000900_payments.sql:33-53`; ausência de `revoke truncate` | Tabelas de devido/plano truncáveis. | Nova migração com `revoke truncate` em `receivable_adjustments`, `payment_installments`, `sales`, `sale_items` e afins. |
| R3 | Médio (pré-L18, não bloqueia L14) | `20261005000900_payments.sql:379-381` | `payments_reverse` cria estorno `manual` (default) de qualquer linha, inclusive `source = 'gateway'`: o razão interno pode desfazer um pagamento Stripe sem reembolso real, contrariando "reembolso por API". | No L18: bloquear estorno manual de linha `gateway` (ou exigir vínculo com `payment_refunds`). |
| R4 | Médio (pré-flag, fail-closed) | `payments.sql:154`, `:260-265`, `:344-346`, `:379-380` | `receivable_create`, `payments_record`, reembolso e estorno inserem sem `currency` (default `EUR`). Com a flag ligada, um pedido não-EUR faz essas funções falharem com `currency_mismatch` (inclusive o gatilho de confirmação `orders_a_receivable_trg`, `payments.sql:408-409`). Seguro (falha fechada), mas a flag não pode ser ligada antes de propagar a moeda. | Registrar como pré-condição do L15/L27 para ligar `multi_currency_ready`. |
| R5 | Baixo | `:25-26` | `provider` aceita qualquer texto: `'stripe'` e `'Stripe'` contornam o índice único. | `check (provider ~ '^[a-z0-9_]{1,40}$')` ou catálogo fechado. |
| R6 | Baixo (segurança) | `:29-31` | `method_detail` é JSON livre; nada impede gravar dados de cartão. | Lista de chaves permitidas (`brand`, `last4`, `wallet`...) na função que grava (L18). |
| I1 | Info | `:34-36` | Origem não restringe `method`/`kind` (ex.: `gateway` + `cash`). | Avaliar no L18. |
| I2 | Info | `:18-23` | FKs de `currency` sem índice: excluir/alterar uma moeda varre as três tabelas. | Aceitável (operação rara, `on delete restrict`). |
| I3 | Info | nome do arquivo | Data futura no nome da migração (ver §1). | Numeração crescente. |

## 8. Testes (`supabase/tests/L14.sql`)

Estrutura: tudo em um `DO` com `exception when others` que só engole a mensagem exata `L14 rollback marker` (`:163-165`) e `rollback` final (`:168`). Não há CTE com `UPDATE` em subconsulta. `pg_temp.expect` (`:3-15`) re-levanta erros inesperados e falha quando não há erro. Qualquer asserção falha de forma visível.

Traçado dos casos de erro esperado (todos falham pelo motivo certo):

| Linha | Caso | Causa real do erro |
|---|---|---|
| 63-64, 113-114, 143-144 | pedido GBP/USD sem liberação | `orders_currency_guard_trg` |
| 65-66 | recebível GBP com `sale_id` inexistente | guarda `before insert` dispara antes da FK `receivables_sale_fk` |
| 67-69 | pagamento GBP em recebível EUR, flag desligada | guarda `_a_` antes do `_b_` match |
| 70-72 | pagamento EUR com recebível inexistente | match passa (`c is null`), FK falha |
| 74-85 | combinações inválidas de origem | `payments_origin_check` (guardas passam, EUR = EUR) |
| 86-94 | `source = 'other'`, `method_detail` array e > 2000 | `payments_source_check` / `payments_method_detail_check` |
| 99-101 | `(stripe, pi_l14_1)` repetido | `payments_provider_ref_uniq` |
| 117-125 | moedas divergentes com flag ligada | `*_currency_match` |
| 131-135 | alterar moeda / alterar ou apagar pagamento | `*_currency_immutable_trg` / `payments_immutable_trg` |
| 146 | `truncate payments` como dono | `payments_no_truncate_trg`; nenhuma tabela além da própria `payments` (`original_id`) referencia `payments`, logo não há erro de FK antes do gatilho e `CASCADE` não é necessário |
| 147-151 | `truncate` como `authenticated` | checagem de privilégio antes de FK/gatilho; `cascade` em `receivables`/`orders` evita erro de FK e testa só o privilégio |

Lacunas:

| ID | Severidade | Linha | Lacuna |
|---|---|---|---|
| T1 | Baixo | 146-151 | Não testa `truncate public.receivables cascade` / `orders cascade` **como dono** (prova de que o `CASCADE` alcança o gatilho de `payments`, cenário equivalente ao `service_role`). |
| T2 | Baixo | 153-157 | Verificação tautológica: só procura `multi_currency_ready = true` no corpo das próprias funções do lote. Não substitui revisão. |
| T3 | Baixo | — | Sem caso para recebível com `order_id` inexistente nem para o caminho `c is null` (R1). |
| T4 | Info | — | Se rodado com `psql -f` sem `\set ON_ERROR_STOP on`, o `ERROR` aparece mas o processo sai com código 0. Recomenda-se `psql -v ON_ERROR_STOP=1`. |
| T5 | Info | 9 | `LIKE` com `_` no código esperado funciona como curinga (afrouxa levemente a comparação); impacto desprezível. |
| T6 | Hipótese | 147-148 | `pg_temp.expect` chamado como `authenticated` depende do `EXECUTE` padrão para `PUBLIC` e do privilégio `TEMP` no banco. Se faltar, o teste falha de forma visível (não passa em silêncio). |

## 9. Ações antes de prosseguir

1. L18: R3 (bloquear estorno manual de linha `gateway`), R5, R6 e `ON CONFLICT` com predicado (§4).
2. Antes de ligar `multi_currency_ready`: R4 (propagar moeda nas funções) e o relatório L15.
3. Migração de correção opcional (não bloqueante): R1 e R2.
4. Teste: acrescentar T1 e T3 ao `L14.sql`; rodar com `ON_ERROR_STOP`.
