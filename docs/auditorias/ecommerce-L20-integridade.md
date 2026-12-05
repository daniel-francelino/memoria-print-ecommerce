# Auditoria de integridade de dados: lote L20 (reembolsos, disputas, fatos fora de ordem)

Escopo: `supabase/migrations/20261204000100_refunds_disputes.sql` e `supabase/tests/L20.sql`, comparados com
`20261005000900_payments.sql`, `20261202000100_payment_gateway_tables.sql`, `20261203000100_gateway_functions.sql` e
`20261203000200_payments_effect_sign.sql`. Só leitura estática: nada foi executado contra banco (nem o L20.sql).

## Veredito

Nenhum achado bloqueante. A disciplina central está correta: o ledger só se move em `succeeded`, idempotente por
`(provider, external_ref)`; `charge.refunded` nunca grava; disputas não regridem nem movem dinheiro; F6 vira exceção
sem perder o fato; os corpos redefinidos preservam o original e a ACL. Restam três riscos médios de integridade
(M1 a M3) e lacunas de teste (T1) para tratar antes da L24 (server function de reembolso) ou nela.

## Verificado (evidência)

| Item | Resultado |
|---|---|
| Idempotência `payment_refund_request` | Lock do recebível (`:262`) antes da busca pela chave (`:267`). Mesma chave com outros dados dá `payment_refund_idempotency_conflict` (`:269-272`). Corrida com chave igual em recebíveis diferentes cai no `unique_violation` e vira conflito (`:286-290`). Replay de `failed` devolve `failed` (teste `:271-272`). |
| Idempotência `payment_refund_confirm` | `payment_refund_settle` trava recebível e depois a linha (`:156-157`). `succeeded` repetido com `payment_id` dá `duplicate` (`:173-175`). O post no ledger procura `(provider, external_ref)` antes de inserir (`:100-111`) e o índice parcial `payments_provider_ref_uniq` (20261201000100:38) é a rede de segurança. |
| Ordem de locks | Todos os caminhos (request, settle, evento de reembolso/charge/disputa, `refund_payment`, `reverse_payment`, `payments_record`, `receivable_set_due`, guard de disputa) travam o recebível antes de linhas de reembolso/disputa/sessão. No caminho do webhook a ordem real é **evento → recebível → linha** (`gateway_event_process` trava o evento em `:698`); nenhum caminho trava recebível e depois um evento alheio, logo não há ciclo. O cabeçalho (`:56`) não menciona o evento: só doc. |
| Máquina de `payment_refunds` | `succeeded` é terminal; `pending` após sucesso é `stale` (`:177-179`); `failed/canceled` após sucesso abre `refund_failed_after_success` sem tocar o ledger (`:180-185`); sucesso após `failed/canceled` posta o dinheiro e abre exceção mantendo a linha (`:187-199`). Transições batem com o guard (20261202000100:441-445). `succeeded` sem `payment_id` conta como aberto em todos os somatórios e o retry pelo confirm/evento preenche o `payment_id` (`:214-221`). |
| Máquina de `payment_disputes` | Só avança pelas transições da guard (`:548-557` = 20261202000100:486-489); evento antigo é ignorado em silêncio; `won/closed` resolvem `dispute:<id>:open`; `lost` abre `dispute:<id>:lost` e mantém o `open`. Nada move o ledger. |
| F6 vira exceção | Insert em subtransação (`:113-124`); exceção `ledger_rejected` gravada fora dela (`:126-131`), portanto persiste. `deadlock_detected`/`serialization_failure` não são capturados (correto). |
| `charge.refunded` | Só compara e abre exceção (`:445-468`); nenhum insert em `payments`. Usa `ev.attempts` pré-incremento: 3 tentativas no total, como o teste espera (`L20.sql:499-504`). |
| Fora de ordem | `gateway_event_wait_receipt` devolve `retry` até `ev.attempts >= 9` (10.ª tentativa termina `processed`, `:315-318`), alinhado com `v_max := 10` do sweep (20261203000100:684). A exceção `receipt_missing` é resolvida quando o recibo chega (`:360`, `:434`, `:518`). O ramo `retry` em `gateway_event_process` (`:726-733`) mantém o que o apply gravou (não é caminho de exceção). |
| `create or replace` | `gateway_event_apply`: idêntico salvo a lista de livemode (`:603-604`) e os ramos L20 (`:671-679`). `gateway_event_process`: idêntico salvo o ramo `retry`. `payments_record`: idêntico ao 20261005000900:211 salvo o bloqueio `:828-834`, posto depois do replay idempotente. `receivable_set_due`: idêntico salvo `:768-775`. `reverse_payment`: idêntico ao 20261202000100:857 salvo `:920-927`. `create or replace` preserva a ACL; nenhuma migração intermédia alterou grants destas funções. |
| `payments_record` só bloqueia gateway | O join exige `payment_sessions.receivable_id = p_receivable` (`:828-832`): recebíveis de PDV/vendas sem sessão nunca casam. |
| DI-31 (c) | `open_gateway > greatest(received - p_target, 0)` só quando `delta > 0` (`:768-775`): equivalente ao limite do guard com o novo devido. Código de erro mapeado em `src/lib/shared/auth/errors.ts:119`. |
| Grants / search_path | Todas as funções novas são `security definer set search_path = public` e só referenciam tabelas qualificadas. Helpers revogados de `public, anon, authenticated, service_role` (`:940-955`); `payment_refund_request` só `authenticated` (`:957-959`); `payment_refund_confirm` só `service_role` (`:960-961`). |

## Achados

### M1 (Média): attach por candidato é heurístico e silencioso — `20261204000100_refunds_disputes.sql:370-378`

Sem linha com o `external_id`, o evento liga-se à linha `requested` **mais antiga** do mesmo pagamento e valor, para
qualquer status (inclusive `failed`/`canceled`), sem abrir exceção. Cenários:

- Dois pedidos do mesmo valor (A antigo, B novo); o Stripe processa B primeiro: `re_B` liga-se a A. O confirm de A
  com `re_A` abre `refund_external_mismatch`; o confirm de B com `re_B` cai em `duplicate` e o update de `payment_id`
  viola `payment_refunds_payment_uniq` → `gateway_record_invalid` (`:224-225`) em loop; depois `re_A` liga-se a B.
  O dinheiro fica certo (mesmo valor e original), mas autor/motivo trocados e o confirm do servidor falha sempre.
- Reembolso feito no dashboard com o mesmo valor de um pedido ainda não enviado: a linha vira `succeeded` com o id
  externo e o servidor, se respeitar o estado, **não** envia o reembolso pedido pela equipe. Nenhuma exceção avisa.
- Um reembolso externo que falha marca `failed` a linha da app e libera o limite.

Mitigação: o mapper já lê `refund.metadata` (`src/lib/shared/payments/stripe/events.ts:208`). Gravar o id da linha
em `metadata` na chamada ao Stripe (L24), propagar como `refs.reference` (novo `GatewayReferenceKind`) e casar por
ele; manter o fallback por valor só quando houver exatamente uma candidata e abrir exceção informativa ao usá-lo.

### M2 (Média): dinheiro que saiu e o ledger rejeitou fora de `payment_refunds` não conta nos limites — `:192-199`, `:394-405`

Reembolso externo rejeitado pelo F6 e sucesso após `failed/canceled` rejeitado não têm linha aberta
(`succeeded` sem `payment_id`): o fato só existe em `payment_exceptions`. `payment_refunds_guard`,
`receivable_set_due` (`:769-771`), `reverse_payment` (`:920-922`) e `refund_payment` ignoram esse valor, então a
equipe pode pedir outro reembolso ou estornar recibo manual sobre um saldo que já saiu no Stripe. Coberto só por
teste de exceção (`L20.sql:485-490`), não pelo efeito nos limites. Mitigação: bloquear `payment_refund_request`,
`refund_payment` e `reverse_payment` enquanto houver `refund_without_payment` aberto do recebível, ou somar
`details.amount_cents` dessas exceções aos totais abertos.

### M3 (Média): linhas `requested` órfãs não expiram — `:234-295`

`payment_refund_request` é executável por `authenticated` direto (PostgREST). Chamada fora da server function, ou
servidor que cai entre o insert e o Stripe, deixa a linha `requested` para sempre: conta como aberta (bloqueia
aumento de devido, estornos e outros reembolsos) e é candidata do M1. Só `service_role` pode cancelar
(`payment_refund_confirm(..., 'canceled')`). As chaves de idempotência do Stripe expiram em ~24 h: reenviar uma
linha antiga com a mesma chave cria um segundo reembolso (detetado depois como externo, não evitado). Mitigação
(L23/L24): varredura que cancela `requested` antigas sem `external_id` após consultar o Stripe, ou tornar o request
`service_role` com `p_actor` (padrão de `payment_session_create`).

### B1 (Baixa): `charge.refunded` abaixo do ledger é aceito como conhecido — `:452-454`

`v_total < v_ledger` (ledger com mais reembolso do que o Stripe declara) devolve `charge_refunded_known` sem
exceção. É divergência real (ex.: sucesso tardio postado indevidamente). Abrir `unknown_event` quando `v_total < v_ledger`.

### B2 (Baixa): `dedupe_key` pode passar de 200 caracteres — `:98`, `:161`, `:194`, `:310`, `:364`, `:400`, `:463`

Refs aceitam até 200 caracteres e as chaves somam prefixo + provider + ref. Estouro gera `check_violation` fora da
subtransação: o evento falha até esgotar (`event_exhausted`), o fato não se perde mas a exceção específica sim. Ids
do Stripe são curtos (risco prático baixo; mesmo padrão já existia na L19). Limitar refs a ~120 ou usar hash.

### B3 (Baixa): namespaces de `dedupe_key` partilhados entre tipos — `:364`, `:383`, `:522`, `:530`

`amount_mismatch:<provider>:<ref>` e `currency_mismatch:<provider>:<ref>` servem a recibos (ref `pi_`), reembolsos
(`re_`) e disputas (`dp_`). Com o Stripe os prefixos não colidem; com outro provedor uma colisão faria a segunda
exceção desaparecer em `on conflict do nothing`. Qualificar com o tipo (`refund:`, `dispute:`).

### B4 (Baixa): exceção resolvida não reabre — `payment_exception_open` (20261203000100:81-88)

Se a equipe resolver `ledger_rejected:*` sem postar (L23) e o retry for rejeitado de novo, nada fica visível. Idem
`dispute:<id>:open` resolvida à mão com a disputa ainda aberta. Tratar na L23 (resolução só via função que verifica
o estado real, ou chave com sufixo de geração).

### B5 (Baixa): moeda de reembolso/disputa não normalizada no SQL — `:362`, `:520` (via `:600`)

`charge.refunded` faz `upper()` (`:412`), refund/dispute comparam o texto cru. Hoje o mapper devolve ISO maiúsculo
(`fromStripeCurrency`), então funciona; `upper(btrim())` no SQL fecha a dependência.

### B6 (Baixa): lock de linha de outro recebível antes da verificação — `:370`, `:537`

A linha achada pelo `external_id` é travada antes de confirmar que pertence ao pagamento do evento (`:381`, `:543`).
Payload incoerente trava linha de outro recebível fora da ordem; não forma ciclo (o ramo retorna logo), só espera.
Filtrar por `original_payment_id`/`payment_id` no próprio `select ... for update`.

### Info

- `payment_refund_ledger_post` captura `raise_exception` amplo (`:121-122`): qualquer erro de trigger em `payments`
  (moeda, bug) vira `ledger_rejected` em vez de evento `failed` com retry. Aceitável; o `error` fica nos detalhes.
- `dispute_exposure` abre `unknown_event` com `session_id` (`:574`), o que bloqueia recibos manuais e novas sessões
  desse recebível (`:828-834`); exceções de reembolso abrem com sessão nula e não bloqueiam. Confirmar que é intencional.
- Após o teto de 10, um evento `receipt_missing` não volta a ser processado mesmo se o recibo for lançado depois:
  depende da L23.

## Testes (`supabase/tests/L20.sql`)

Estrutura falha quando deve: `pg_temp.expect` compara o código exato e relança o resto; o `do` só engole o marcador
final (`:607-611`). Lacunas:

- **T1 (Média)** `:566-567` é vácua: verifica um recibo manual de `r[2]` gravado em `:179`, antes de qualquer
  exceção. Não prova que `payments_record` segue livre num recebível sem sessão enquanto há exceções abertas. Chamar
  `payments_record` em `r[13]`/`r[14]` depois de `:560`.
- Sem caso para: duas `requested` do mesmo valor (M1); `external_ref_conflict` (`:101-111`); `unique_violation` →
  `gateway_record_invalid` (`:224`); refund achado por `external_id` de outro pagamento (`:381`); disputa com
  `payment_id` divergente (`:543`); `requires_action` → `pending`; sucesso após `canceled`; livemode em disputa e
  `charge.refunded`; `v_total < v_ledger` (B1); efeito de M2 nos limites; ACL preservada de `payments_record`,
  `receivable_set_due` e `reverse_payment` após o replace (só `gateway_event_process` é verificado em `:172`).
- `:288-289` e `:298-299` inserem em `payments` como owner, contornando `refund_payment`; válido para simular F6,
  mas cria um estado que os caminhos reais impedem.
- Concorrência real não coberta (declarado em `:5`).

## Recomendações por ordem

1. M1 e M3 antes ou junto da L24 (metadata no reembolso, expiração/cancelamento de `requested`).
2. M2 antes de liberar reembolso à equipe em produção.
3. T1 e casos em falta no `L20.sql`.
4. B1 a B6 numa migração de endurecimento.
