# Auditoria de integridade — lote L18 (tabelas do gateway e fila de jobs)

Data: 2026-11-27 · Escopo: `supabase/migrations/20261202000100_payment_gateway_tables.sql` (M) e `supabase/tests/L18.sql` (T). Leitura estática; nada foi executado em banco. Referências: `20261005000900_payments.sql`, `20261201000100_money_currency.sql`, `20261201000200_money_currency_hardening.sql`.

## Veredito

Sem achado crítico ou alto. A base está sólida: unicidades, imutabilidade, versão forçada pelo gatilho, bloqueio de delete/truncate (privilégio e gatilho), grants dos `jobs_*` e a redefinição R3 conferem. Há 6 achados médios que devem ser fechados antes ou dentro do L19 (as funções que escrevem nestas tabelas) e lacunas no teste, uma delas uma asserção vazia.

## Verificado e conforme (evidência)

| Item | Evidência |
|---|---|
| Unicidades `(provider, external_id)` em sessions/refunds/disputes, `(provider, event_id)` em events, `idempotency_key` em sessions/refunds, `dedupe_key` em exceptions/jobs, `payment_id` único em refunds | M:77-78, 123, 160-162, 192, 223, 251 |
| Provider em minúsculas por regex (não dá para contornar o unique pela caixa) | M:54, 104, 144, 176 |
| Uma sessão ativa por recebível/checkout (índices parciais em `created/open/processing`) | M:87-92 |
| Sessões, refunds, disputes e exceptions: `version` forçado a 1 no insert e a `old+1` no update; colunas de identidade e valor imutáveis; campos "write-once" (`external_id`, `order_id`, `url_hint`, `superseded_by`, `payment_id`, `processed_at`) | M:279-311, 405-433, 452-469, 481-491 |
| Delete/truncate: `revoke all` de `service_role` incluído, devolve só `select, insert, update`; gatilhos `before delete/truncate` também barram o dono; truncate em cascata dispara os gatilhos das tabelas filhas | M:548-571, 823-829 |
| `jobs_*` executáveis só por `service_role` (revogado de public/anon/authenticated) | M:839-847 |
| Ordem dos gatilhos: `*_a_currency_guard` (moeda liberada) antes de `*_b_guard` (moeda = recebível/pagamento); CHECKs depois dos gatilhos BEFORE | M:520-537 |
| R3: assinatura, `security definer`, `search_path` e corpo idênticos aos de `20261005000900_payments.sql:292-385`, apenas com os acréscimos M:741-743, 750-754 (refund) e M:782-784 (reverse). ACL preservado pelo `create or replace` e reafirmado em M:849-850 | comparação linha a linha |
| R6 e I1 como CHECK em `payments`; `payments_immutable` não interfere (CHECK só avalia insert) | M:28-47 |
| `jobs_claim`: `for update skip locked` (com re-checagem do predicado após o lock), retomada de lease vencida, lease vencida no limite vira `dead` antes da seleção | M:612-633 |
| `jobs_fail`: backoff `base * 2^(attempts-1)` limitado a `max`; `dead` quando não repetível ou no limite | M:679-685 |
| `jobs_complete` idempotente em `done`; exige dono do lock nos demais estados | M:645-650 |
| `jobs_enqueue` idempotente por `dedupe_key` e recusa kind divergente | M:587-597 |
| RLS: só leitura, `payments.view` (sessions/refunds/disputes) e `payments.gateway` (events/exceptions/jobs) | M:810-821 |
| Códigos de erro novos mapeados em `src/lib/shared/auth/errors.ts` (9/9) | grep |

## Achados

### M1 — Médio — `processing→received` sem lease nem dono permite processamento duplo
M:353. O evento não tem `locked_by`/`locked_until`. Se o L19 gravar `processing` numa transação e processar noutra, nada distingue um worker vivo de um travado; quem devolver o evento para `received` deixa um segundo worker processá-lo enquanto o primeiro ainda corre. A transição também contradiz o cabeçalho "States only move forward" (M:14), junto com `dead>queued` (M:513).
Recomendação: decidir no L19 entre (a) processar numa única transação (o `processing` nunca é visível após commit e a transição pode sair), ou (b) dar ao evento lease + dono, como em `jobs`, e só permitir `processing→received` com lease vencida. Corrigir o comentário.

### M2 — Médio — Disputa não limita a soma nem considera reembolsos; reembolso ignora disputas
M:443-451 compara só `new.amount_cents > p.amount_cents`. Duas disputas no mesmo pagamento (ids diferentes) ou disputa total sobre pagamento já parcialmente reembolsado passam. O inverso também: M:388-404 não conta disputas abertas/perdidas. O modelo pode registrar mais dinheiro devolvido do que recebido. E a disputa perdida não tem vínculo com o razão (`payments`), ao contrário de `payment_refunds.payment_id`.
Cuidado: disputa é fato do provedor, e recusá-la no banco faria o evento falhar para sempre. Recomendação: no L19, aceitar e gerar `payment_exceptions` (`duplicate_charge` ou um kind novo) quando `disputas + reembolsos > recebido`; definir como a disputa perdida entra no razão (decisão para o `financial-auditor`).

### M3 — Médio — Teto de reembolso do gateway diverge do manual
Manual: `refund_payment` limita a `received − due` (só excedente) em M:731. Gateway: M:392 limita a `received`. Um reembolso pelo gateway pode deixar `received < due` sem ajuste do devido, e o recebível volta a `partial/pending` com o pedido ativo. Pode ser intencional (reembolso por cancelamento precede o ajuste), mas a regra não está escrita. Recomendação: o L19 deve ajustar o devido (`receivable_set_due`) na mesma transação, ou registrar a regra em `docs/modulos/pagamentos.md`.

### M4 — Médio — O token de lock de job é o nome do worker, não a reivindicação
M:627, 648, 675. Se duas instâncias usarem o mesmo `p_worker`, ou se o mesmo worker reivindicar de novo a própria lease vencida, a execução antiga consegue concluir ou falhar a nova reivindicação. Recomendação: token por reivindicação (uuid devolvido por `jobs_claim` e exigido em complete/fail), ou comparar também `attempts`. No mínimo, documentar que `p_worker` precisa ser único por processo e por reivindicação.

### M5 — Médio — Payload de job imutável e não apagável (RGPD/LGPD)
M:506 congela `payload` e M:568-571 proíbe delete. Um job `email.send` com e-mail ou endereço fica para sempre, sem o caminho de redação que os eventos têm (M:126-127, 347-348). O mesmo vale para `payment_exceptions.details` (M:486). Recomendação: proibir PII no payload (só ids) por contrato ou adicionar redação única como em events. Encaminhar ao `security-analyst`.

### M6 — Médio (latente) — `dead→queued` sem zerar `attempts` trava a fila inteira
M:508 e 513 permitem `dead→queued` mantendo `attempts = max_attempts`. Em seguida, `jobs_claim` faz `attempts + 1` (M:627) e viola `jobs_attempts_check` (M:252). Como é uma única instrução, o lote todo aborta e nenhum job é reivindicado (poison pill). Hoje nenhuma função faz o requeue. Recomendação: no guard, exigir `attempts = 0` (e `last_error` nulo) em `dead>queued`; no claim, filtrar `attempts < max_attempts` também para `queued/failed`.

### Baixos
- B1 — M:424-430: o vínculo do reembolso com o razão não confere `m.external_ref = new.external_id`. Dois reembolsos parciais de mesmo valor podem ficar com os vínculos trocados; o total não muda, mas a rastreabilidade sim.
- B2 — M:296-300: falta `canceled>succeeded`. Se o cancelamento local correr contra um pagamento já aceito no Stripe, a sessão não acompanha. O L19 não pode depender da transição da sessão para gravar o pagamento; usar exceção `late_payment`. Hipótese a confirmar: um refund do Stripe pode passar de `succeeded` para `failed` (M:419-421 não permite, e M:163 amarra `payment_id` a `succeeded`). `[confirmar na doc do Stripe]`
- B3 — M:36-40: R6 limita chaves, mas um valor com 12 ou mais dígitos (`"brand":"4242424242424242"`) passa. Sugerido: recusar `\d{12,}` em qualquer valor. Strings vazias também passam.
- B4 — M:45-47: os CHECKs entram validando linhas existentes de `payments`. Se alguma violar, a migração falha, e como `payments` é imutável a correção exige desligar gatilho. Sugerido: pré-checagem (ou `not valid` + `validate`) antes de aplicar no remoto.
- B5 — Eventos `failed` não têm teto nem `dead` (M:113, 354): retentativa infinita. `jobs` e `events` não têm `version` (o lock é por estado/dono).
- B6 — No insert, `created_at`/`opened_at`/`created_by` vêm do chamador (M:74, 186): `service_role` pode antedatar e contornar `expires_at > created_at` (M:84).
- B7 — `superseded_by` aceita ciclo (A→B, B→A) e não exige sessão anterior terminal (M:303-308). `checkout_id` sem FK (tabela ainda não existe). Sessão `checkout` não valida `order_id`.
- B8 — Em `done`, `completed_at`, `run_at`, `last_error` e `attempts` continuam mutáveis (M:505-508). Em `dispute` fechada, `outcome` também (M:460).
- B9 — `refund_payment` grava sem `currency` (padrão EUR) (M:756-760). Com multimoeda, o reembolso manual de um recebível não-EUR falha com `currency_mismatch`. Herdado; tratar antes de ligar `multi_currency_ready`.
- B10 — `jobs` genérico (e-mail, etc.) fica visível a quem tem `payments.gateway` (M:820).

## Teste `supabase/tests/L18.sql`

O mecanismo falha quando deve: `expect` levanta "expected error…, got none" fora do bloco que captura (T:8-16); asserções e erros inesperados são relançados pelo handler externo (T:432-433); `ON_ERROR_STOP` encerra. As mensagens de constraint e de privilégio contêm os nomes esperados.

Problemas:
- T1 — Baixo — Asserção vazia, T:263-267 ("failed refunds free the room"). Com `rf2` contado como aberto, `5000+200 ≤ 5850` (recebível) e `5000+200+150 ≤ 6000` (original) passariam igualmente. Usar um valor que só caiba se `failed` for excluído (ex.: 5700).
- T2 — Baixo — T:172 diz testar a imutabilidade da moeda, mas o erro vem de `external_id`. A moeda não é testada isoladamente.
- T3 — Baixo — T:116 testa 4500 contra o teto manual de 4000, mas não a fronteira (4000 aceito, 4001 recusado).
- T4 — Baixo — `now()` é constante na transação, então leases e backoff são testados com relógio parado (válido, mas não cobre `clock_timestamp`). Jobs `running` com lease vencida pré-existentes no banco não são neutralizados por T:62 e podem causar falso negativo em T:313.
- Lacunas sem teste: `processing→received` (M1); `payment_sessions_one_active_checkout_uniq`; `superseded_by` válido; `order_id` write-once; segunda disputa no mesmo pagamento (M2); reivindicação repetida pelo mesmo worker (M4); `dead→queued` (M6); usuário com `payments.view` sem `payments.gateway` (separação de leitura); R6 com valor numérico longo (B3).

## Ações recomendadas (ordem)
1. Antes do L19: decidir M1 (transação única ou lease) e M6 (guard de requeue); corrigir T1.
2. No L19: M2 (exceção para disputas/reembolsos acima do recebido e ledger da disputa perdida), M3 (ajuste do devido ou regra documentada), M4 (token por reivindicação), B1 (conferir `external_ref`).
3. Com `security-analyst`: M5 e B3. Com `financial-auditor`: M2 e M3.
