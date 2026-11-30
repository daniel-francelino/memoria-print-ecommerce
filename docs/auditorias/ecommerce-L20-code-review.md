# L20 — revisão de código (reembolsos, disputas, fatos fora de ordem)

Escopo: `supabase/migrations/20261204000100_refunds_disputes.sql`, `supabase/tests/L20.sql`, ajuste em `supabase/tests/L19.sql`, edições em `src/lib/shared/auth/errors.ts`, `src/lib/shared/payments/records.ts`, `src/lib/shared/supabase/database.types.ts`. Revisão somente leitura.

## Validação realmente executada

- `npm run check:consistency`: verde (permissões, códigos de erro, notificações, ServiceRpc). A comparação de CHECK não rodou (banco local desligado).
- `prettier --check` em errors.ts e records.ts: ok. `file errors.ts`: UTF-8.
- SQL e testes NÃO executados (sem banco). Tudo abaixo sobre SQL vem de leitura e de diff contra as versões anteriores.

## Veredito

Aprovado com 1 correção obrigatória (teste L20 falha por dado de partida) e 1 ressalva de média severidade.

## Achados

### ALTA — `supabase/tests/L20.sql:177-180` o teste aborta no setup de r[2]

`r[2]` é criado com base 1000 (linha 125). `pay2` grava 1000 de recebimento gateway; depois `payments_record(r[2], 500 cash)` calcula `total(500) > due(1000) - (received(1500) - 500) = 0` e levanta `payment_exceeds_balance`. O `ON_ERROR_STOP` interrompe o script antes de qualquer verificação de reembolso. As linhas 307-321 supõem received 1500 e due 1000. Correção sugerida: criar r[2] com base 1500 e, depois dos dois recebimentos, `receivable_set_due(r[2], 1000, ...)` (redução; não há reembolso aberto ainda). Depois de corrigir, reler 307-321: com received 1500 / due 1000, o reembolso de 500 cabe e `reverse_blocked` em 317 se confirma (1500-500-1000 = 0 < 500).

### MÉDIA — `20261204000100_refunds_disputes.sql:372-377` casamento por "único requested" pega o mais antigo

O cabeçalho (linha 41) e o contrato dizem "o único `requested` do mesmo pagamento e valor", mas o código usa `order by created_at limit 1`. Com dois pedidos de mesmo valor ainda sem confirmação, o evento do reembolso B pode ser ligado à linha A. O dinheiro não erra (valores iguais), mas o `external_id` fica cruzado e a confirmação posterior de B vira `refund_external_id_mismatch`. Correção: contar as candidatas; se houver mais de uma, não casar (tratar como reembolso externo só após `retry`, ou abrir exceção).

### BAIXA

- `src/lib/shared/payments/records.ts` (`PaymentExceptionReason`): faltam razões que o SQL grava (`refund_unmappable`, `charge_refunded_unmappable`, `dispute_unmappable`, `dispute_payment_mismatch`, `refund_succeeded_after_failed|canceled`, `processing_stale`, `event_exhausted`, `external_ref_conflict`). O enum só vale se for completo; o `check:consistency` não cobre isso.
- `supabase/tests/L20.sql:566-567`: a asserção "receivable sem sessão nunca bloqueado" só conta recebimentos manuais já feitos; não prova o caminho. Trocar por um `payments_record` novo em r[2] depois de abrir exceção em r[12].
- `supabase/tests/L20.sql:586-596`: depende de trigger de criação de `profiles` ao inserir em `auth.users`, de `roles(key, name)` bastar e de `payments.view` dar leitura de `payment_refunds`. Não verifiquei; só há a asserção da linha 591. Ficam sem confirmação até rodar.
- `payment_refund_settle` (linhas 187-199): sucesso depois de `failed/canceled` mantém a linha `failed` com o movimento no livro. Coerente com o desenho e coberto pelo teste (linhas 262-268, 522-533), mas a linha não aponta `payment_id`; quem consultar só `payment_refunds` não vê o dinheiro que saiu. A exceção `refund_after_*` cobre o aviso.

## Conferido sem problema

- `gateway_event_apply` (584-685): ramos do L19 idênticos à versão corrente do L19 (livemode, payment.processing/failed/expired com `session_not_attached`, payment.succeeded, attempt_failed, ignored sanitizado, unknown_kind). Novos: livemode estendido aos 6 kinds e despacho para refund/charge/dispute. Assinatura e ACL preservadas (create or replace).
- `gateway_event_process` (687-745): diff contra o L19 = só o bloco `retry` (state failed, backoff igual, session_id preservado). O `ev.attempts` lido antes do incremento é coerente com os limites: `wait_receipt` encerra com `attempts >= 9` (10ª tentativa, igual ao teto da varredura) e `charge.refunded` tenta duas vezes e exceção na terceira (teste 500-504 bate).
- `receivable_set_due`, `payments_record`, `reverse_payment`: diff contra 20261005000900 / 20261202000100 mostra apenas os blocos declarados (DI-31 c; bloqueio por exceção de dinheiro aberta, depois do replay idempotente; reembolso gateway aberto no estorno). Assinaturas e GRANTs preservados.
- Payload × `src/lib/shared/payments/types.ts`: `refs.paymentId/chargeId/refundId/disputeId` (116-119), `refundedTotalCents` (134), `objectStatus` (137) existem. `currency` no nível raiz do `charge.refunded` e `method/methodDetail` continuam a cargo do L21 (já documentado no cabeçalho de 20261203000100).
- Nomes: todas as funções chamadas existem (`payment_exception_open`, `gateway_event_peek_session`, `payment_dispute_exposure`, `gateway_event_outcome`). Dedupe keys dos testes batem com as da migração. Transições de `payment_refunds` e `payment_disputes` usadas respeitam os guards (inclui `requested>succeeded` sem `payment_id` no ramo F6).
- Grants: auxiliares revogadas de todos os papéis; `payment_refund_request` só `authenticated`; `payment_refund_confirm` só `service_role`; testes verificam por catálogo.
- `errors.ts`: todos os códigos novos mapeados (`payment_refund_not_found`, `payment_refund_idempotency_conflict`, `refund_exceeds_after_adjustment`, `payment_manual_blocked_exception`, `payments_effect_sign_check`, mais os de sessão do L19).
- `L19.sql` (ajuste): a asserção do hook aceita `processed` (unmappable após L20) ou `ignored/handled_by_l20`; coerente com ambos os estados do banco.

## Riscos restantes

SQL e testes L20/L19 nunca executados; rodar `supabase/tests/L19.sql` e `L20.sql` em banco isolado antes de aceitar o lote. Concorrência real (duas sessões) não coberta.
