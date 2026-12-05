# Auditoria financeira — Lote L19 (funções do gateway)

Data: 2026-11-27 · Escopo: `supabase/migrations/20261203000100_gateway_functions.sql` e `supabase/tests/L19.sql` (leitura apenas; nada foi executado contra banco). Contexto lido para verificar: `20261005000900_payments.sql` (receivable_due/received, receivable_balances, payments_record), `20261202000100_payment_gateway_tables.sql` (guards, refund_payment, reverse_payment, payment_refunds_guard/DI-31), `20261201000100_money_currency.sql`.

Validação realmente feita: leitura e raciocínio sobre o SQL. O `L19.sql` não foi executado nesta auditoria.

## Veredito

Aprovado com ressalvas para seguir a L20/L21. Nenhum caminho grava pagamento com valor ou moeda diferentes da sessão; a idempotência impede contabilizar duas vezes; centavos e moeda estão corretos. O risco principal é **dinheiro real que fica fora do livro** (duplicate_charge/exceeds_balance, amount_mismatch, orphan, settle_failed) sem um caminho de reembolso no livro e sem trava contra cobrar de novo. Isso não bloqueia a L19, mas **bloqueia ir para produção** até a L20 fechar o tema.

## Verificações

| Item | Resultado | Evidência |
|---|---|---|
| Teto da sessão = devido − recebido | OK. `greatest(receivable_due − receivable_received, 0)`; o caller pode pedir menos (sinal), nunca mais; valor ≤ 0 rejeitado. Igual a `receivable_balances.to_collect_cents`. | gateway_functions.sql:152-159; payments.sql:109, 133-143 |
| Nunca grava com valor/moeda divergente | OK. Moeda (após `upper`) e valor (`is distinct from`, então null não paga) abrem exceção e retornam sem INSERT; INSERT usa `s.currency`, não a do evento. Valor não inteiro/negativo no payload vira null → amount_mismatch. | :279-290, :311-312, :411-413; teste L19.sql:227-257 |
| late_payment grava | OK. Sessão expired/failed/canceled com valor e moeda certos e dentro do a receber grava e abre `late_payment`; só `expired>succeeded` é transição válida, failed/canceled ficam no estado. | :322-329; tables.sql:315-319; teste L19.sql:259-270 |
| duplicate_charge não grava | Conforme desenho, mas com risco (ver F1 e resposta abaixo). | :292-306; teste L19.sql:272-282 |
| Pagamento acima do a receber | Não grava, abre `duplicate_charge` com `reason = exceeds_balance` e `to_collect_cents`. Cobrança inteira fica fora (não há split). | :299-306 |
| Gateway no livro | `amount_cents = effect_cents =` valor bruto; taxa Stripe não modelada (F5). Correto para o recebível do cliente (o cliente pagou o bruto). | :308-313 |
| Trigger F6 (refund gateway no livro) | Limite por original (Σ refunds não estornados + novo ≤ original) e por recebível (recebido − novo ≥ 0). Mais largo que DI-31 (recebido − devido), o que é coerente: o livro registra **fatos**; DI-31 vale no **pedido** (`payment_refunds_guard`). Ressalvas F3/F6. | :555-584; tables.sql:411-426 |
| Recebível volta a "a receber" | Recibo gravado reduz o a receber; exceções não mexem no livro; refund no livro aumenta o a receber se passar do excedente (F6). | — |
| Centavos inteiros | OK. bigint; regex `^[0-9]{1,15}$`; sem float. | :411-412 |
| Moeda | OK. Sessão herda a do recebível (guard confere no INSERT); pagamento usa a da sessão; refund exige mesma moeda do original; disputa idem. Moedas sem decimais não tratadas [confirmar quando houver outra moeda além de EUR]. | :174, :279, :567; tables.sql:339-341 |
| method_detail sem PII/cartão | OK. Allowlist de chaves, só strings 1–40, bloqueia 12+ dígitos, `last4` só 4 dígitos, `country` 2 letras; o CHECK da tabela repete a regra. Brand/last4/país não são dado sensível de cartão (PAN truncado). Os `details` das exceções não carregam method_detail. | :42-54; tables.sql:38-58; teste L19.sql:187-198, 297-306 |
| Idempotência | OK. Evento processed/ignored = replay; `(provider, external_ref)` único com checagem prévia + `on conflict do nothing`; exceções por `dedupe_key`; recebível travado antes da sessão (mesma ordem em create/record), serializa com `payments_record`. Ressalva: depende de `external_ref` determinístico (F2). | :265-272, :314-320, :463-470, :63-66 |

## Achados

**F1 — Alta (bloqueia produção, não a L19).** Dinheiro real fora do livro sem caminho de saída. `exceeds_balance`/`session_succeeded` (:292-306), `amount_mismatch` (:285-290), `orphan_payment` (:415-421) e `settle_failed` (:423-427) não gravam `payments`. Consequências:
- Reembolso pelo fluxo do livro é impossível: `payment_refunds_guard` exige `original_payment_id` em `payments` com `source = gateway` (tables.sql:401-406). Sobra reembolsar pelo dashboard da Stripe, cujo webhook `charge.refunded` cairá em `refund_without_payment` (L20).
- Conciliação: payouts da Stripe incluirão valores que nenhum relatório de recebimentos (`reports.sql:197-200`, soma de `effect_cents`) mostra. A exceção é a única ponte; precisa de relatório "caixa no gateway sem livro" [L20/L22].
- Em `amount_mismatch` o recebível continua "a receber" e nada impede `payment_session_create` de abrir outra sessão (:161-169), induzindo o cliente a pagar de novo. Recomendação: bloquear nova sessão (e alertar em `payments_record` manual) enquanto houver exceção aberta de dinheiro (`amount_mismatch`, `currency_mismatch`, `duplicate_charge`) no recebível.

**F2 — Média.** `external_ref` não determinístico: `coalesce(paymentId, sessionId, 'session_'||id)` (:430-431). Se um evento chega sem `paymentId` e outro com, o mesmo dinheiro ganha duas referências: o segundo vira `duplicate_charge` falso (hoje) ou **dupla contabilização** (se F1 for resolvido gravando). E a L20 não casará `charge.refunded` (que traz o PaymentIntent) com o recibo gravado pelo id da sessão. Recomendação: em `payment.succeeded`, exigir `refs.paymentId`; sem ele, exceção ou falha, nunca fallback.

**F3 — Média.** Nenhuma regra no banco amarra o sinal: `effect_cents` só é `not null` (payments.sql:62). O trigger F6 mede limite por `amount_cents` (:571-575), mas o saldo usa `effect_cents`; um refund gateway com `effect_cents` positivo ou diferente de `-amount_cents` passa. Recomendação (migração nova): CHECK `(kind = 'receipt' and effect_cents = amount_cents) or (kind = 'refund' and effect_cents = -amount_cents) or kind = 'reversal'`, depois de checar as linhas existentes (tabela imutável).

**F4 — Média.** Pagamento atrasado de sessão substituída não expira a sucessora. Sessão A (expired, `superseded_by` B) paga tarde é gravada (:322-325), mas B continua `open` pelo valor cheio; se o cliente pagar B, cai em `duplicate_charge`. Recomendação: ao gravar `late_payment` de sessão com sucessora ativa, expirar a sucessora e devolver `external_id` para expirar no provedor (como :182-184).

**F5 — Média (pendência contábil).** Taxa da Stripe não modelada: recibo bruto está certo para o recebível, mas payout = bruto − taxa − refunds − disputas. Sem `balance_transaction` (taxa, líquido, data de disponibilidade) a conciliação de caixa e a margem (custo Gelato + taxa) ficam incompletas. [confirmar com o dono/contador: taxa como despesa por transação ou por payout; quando entra (L2x)].

**F6 — Média (para L20).** Refund no livro além do excedente reabre o recebível sem aviso: o trigger aceita até `recebido − novo ≥ 0` (:574-575), então um refund feito no dashboard (fora de DI-31) deixa `to_collect > 0`, o pedido parece "a receber" de novo e notificações de atraso podem voltar. A L20 deve: (a) abrir exceção quando um refund levar recebido abaixo do devido; (b) ajustar o devido (`receivable_set_due`, cancelamento/devolução) **antes ou junto** do refund; (c) quando o trigger rejeitar um fato vindo do provedor (`refund_exceeds`), virar exceção, não evento `failed` até esgotar.

**F7 — Média (para L21).** Órfão falso: `gateway_event_lock_session` acha a sessão só por `sessionId` ou `reference` (:350-375). Se a ingestão mapear dois tipos Stripe para `payment.succeeded` (ex.: `checkout.session.completed` e `payment_intent.succeeded`, este sem `sessionId`), o segundo vira `orphan_payment` de dinheiro já gravado. Recomendação: mapear um só tipo, ou procurar antes em `payments` por `(provider, paymentId)` e devolver `duplicate`.

**Baixas.**
- B1: `effective_date = current_date` (:311): data de processamento no fuso do banco, não a do pagamento; webhook após meia-noite muda o dia do caixa. Usar o timestamp do provedor [confirmar fuso de fechamento].
- B2: dedupe de `orphan_payment` por `event_id` (:417), não pela referência do pagamento: o mesmo dinheiro órfão sob dois eventos gera duas exceções (risco de contar duas vezes numa conciliação feita por exceções).
- B3: `external_ref` já gravado em outro recebível levanta `gateway_record_invalid` (:267-268): o evento fica `failed` até esgotar, sem linha em `payment_exceptions`.
- B4: método desconhecido no payload vira `other` em silêncio (:432-435); a chamada direta rejeita. Aceitável; registrar no relatório de ingestão.
- B5: replay de `payment_session_create` devolve a sessão antiga mesmo `expired`/`succeeded` (:143-150); o caller da L21 precisa tratar `state`.

**Lacunas de teste (L19.sql).** Faltam: late payment de sessão substituída (F4); ramo do limite por recebível do trigger F6 isolado (:575); refund com sinal errado (F3); late payment de sessão `failed` (estado permanece `failed`); evento `payment.succeeded` sem `paymentId` (F2); manual + gateway concorrentes de verdade (o próprio arquivo admite em L19.sql:3-4).

## Resposta: "pagamento acima do a receber → duplicate_charge sem gravar" é aceitável?

**Aceitável só como estado transitório da L19; não como regra final.** Recomendo **gravar e abrir exceção** quando valor e moeda batem com a sessão:

1. É dinheiro real que já entrou: o mesmo princípio que justifica gravar `late_payment`. Fora do livro, o caixa no gateway diverge dos relatórios.
2. O modelo já suporta excesso: `receivable_balances` tem `to_refund_cents` e o status `refund_pending` (payments.sql:110-111), e o limite DI-31 (recebido − devido) passa a permitir naturalmente o reembolso pelo fluxo da L20 (`payment_refunds`), que hoje é impossível porque não existe a linha `payments` original (F1).
3. Exemplo do teste: devido 2000, pago 1500 em dinheiro + 2000 no cartão. Gravando, recebido 3500, a reembolsar 1500, refund de 1500 no cartão (≤ original 2000) e sobra 500 no cartão + 1500 em dinheiro: correto. Sem gravar, os 2000 ficam invisíveis.

Pré-condições para mudar (senão gravar vira dupla contabilização): F2 resolvido (`paymentId` obrigatório) e F7 resolvido (um só tipo de evento por pagamento ou busca por `paymentId`). `currency_mismatch` deve continuar **sem gravar** (o livro é na moeda do recebível). `amount_mismatch` pode continuar sem gravar até haver regra, mas precisa da trava de F1. Decisão do dono do produto: [confirmar].

## Pendências contábeis [confirmar]

- Gravar excesso/duplicidade com exceção (recomendado) ou manter fora do livro.
- Tratamento da taxa Stripe (despesa por transação ou por payout) e conciliação por payout/`balance_transaction`.
- Data contábil do recebimento (timestamp do provedor, fuso de fechamento).
- Quem resolve exceções de dinheiro, prazo e evidência mínima na `resolution`.
- Receita ≠ caixa: o reconhecimento de receita não deve sair de `payments`; o impacto de IVA/OSS em refunds e excessos fica com o contador.
- Moedas além de EUR (expoente da moeda, zero-decimal) antes de liberar outra moeda.
