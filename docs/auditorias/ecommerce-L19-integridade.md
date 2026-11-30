# Auditoria de integridade de dados: lote L19 (funções do gateway)

Escopo: `supabase/migrations/20261203000100_gateway_functions.sql` (abaixo **G**) e `supabase/tests/L19.sql` (abaixo **T**). Referências cruzadas: `20261202000100_payment_gateway_tables.sql` (**L18**), `20261005000900_payments.sql`, `20261201000100_money_currency.sql`.

Método: leitura estática. Nada foi executado (nem `L19.sql`, nem teste de concorrência). Achados marcados "hipótese" dependem de comportamento em execução não verificado.

## Veredicto

Sem achado bloqueante. Idempotência por evento e por `(provider, external_ref)` correta; subtransação preserva o registro e desfaz efeitos; estados não retrocedem (as guardas do L18 impõem); `payment_disputes_guard` preserva o corpo do L18. Ficam 3 médios (saídas ausentes para estados presos e eventos com dinheiro descartados em silêncio) e baixos.

## Achados

### M1. Sessão em `processing` não tem saída (Médio)
- G:165-166 bloqueia nova sessão enquanto houver uma em `processing`. G:403 só expira `created/open`; nada expira `processing` por tempo, e não há função administrativa.
- Se o evento final (`payment.succeeded`/`payment.failed`) se perder, esgotar tentativas (M2) ou vier sem referência resolúvel, o recebível fica sem cobrança online para sempre (`payment_session_in_progress`).
- Correção: varredura de sessões `processing` com `expires_at` (ou prazo próprio de métodos assíncronos) vencido → `expired` (a transição `processing>expired` já existe no L18:318), mais exceção `payment_exceptions` para revisão. Teste: sessão `processing` vencida é liberada; `session.expired` em `processing` hoje é ignorado (documentar ou aceitar).

### M2. Eventos com dinheiro podem ser descartados sem exceção (Médio)
- Esgotados: G:529-530 deixa de reprocessar `failed` com `attempts >= p_max_attempts`; G:547-548 só **conta** (`exhausted`). Nenhuma linha em `payment_exceptions`: um `payment.succeeded` com falha permanente (ex.: `paymentId` > 200 chars, T:370) some da fila sem alerta persistente.
- `livemode_mismatch` (G:390-391) vira `ignored`, que é terminal (L18:371-373). Uma configuração errada de `p_expected_livemode` engole pagamentos reais sem rasto além de `last_error`.
- `p_max_attempts` é parâmetro por chamada: chamadores diferentes dão limites diferentes ao mesmo evento.
- Correção: ao esgotar (ou com `livemode_mismatch` em `payment.succeeded`), abrir exceção (`unknown_event`/`settle_failed`) com dedupe por evento; fixar o limite no servidor.

### M3. A varredura roda todos os eventos numa só transação (Médio/Baixo)
- G:31 diz "uma transação por evento", mas `gateway_events_sweep` (G:524-545) chama `gateway_event_process` em laço dentro da mesma transação. Os locks de evento (até `p_limit`) e de **cada recebível** tocado ficam presos até o fim da varredura.
- Ordem de locks real: **evento → recebível → sessão** (G:463, depois G:89/91). Nenhum outro caminho pega evento depois de recebível, então não há ciclo com `refund_payment`, `reverse_payment`, `payments_record` nem com `payment_disputes_guard` (todos pegam só o recebível; L18:802, L18:878, payments.sql:225, G:599).
- Hipótese: duas varreduras concorrentes com conjuntos disjuntos (SKIP LOCKED) que tocam os recebíveis R1 e R2 em ordem inversa travam entre si. O `deadlock_detected` acontece dentro do bloco `exception when others` (G:476-481): o evento vítima vai para `failed` com backoff, sem perda. Ainda assim gera tentativas falsas e esconde contenção.
- Um webhook que chama `gateway_event_process` para um evento já travado pela varredura espera até o fim dela, o que vai contra "responder 2xx rápido".
- Correção: o worker chama `gateway_event_process` por evento em RPCs separadas (a varredura só lista ids), ou usa um advisory lock para ter uma única varredura por vez. Corrigir o comentário G:31.

### B1. O caminho ON CONFLICT não valida o pagamento existente (Baixo)
- G:316-319 devolve `duplicate` com o `payment_id` de qualquer linha com a mesma `(provider, external_ref)`, sem a checagem de G:267 (mesmo recebível, `kind = receipt`). Só é alcançável com o mesmo id de pagamento em recebíveis diferentes, ou por corrida entre recebíveis diferentes. Nesse caso o evento fica ligado ao pagamento de outro recebível (G:495).
- Correção: repetir a validação de G:267 após o fallback e levantar `gateway_record_invalid`.

### B2. Busca por referência falha se a sessão já está anexada e o evento não traz `sessionId` (Baixo)
- G:365: `(external_id is null or external_id = v_sid)` com `v_sid` nulo e sessão anexada dá NULL, e o evento vira `orphan_payment` (G:416), mesmo com a sessão conhecida. Depende do contrato do L21 (eventos de `payment_intent` sem `sessionId`).
- Hipótese de corrida: a busca acontece antes do lock (G:360/364). Se um `attach` concorrente gravar outro `external_id` antes de G:370, a sessão é usada sem conferir que `s.external_id = v_sid`.
- Correção: aceitar `external_id = v_sid or v_sid is null` no ramo por referência e reconferir `external_id` depois do lock.

### B3. Pagamento tardio numa sessão supersedida deixa a sessão nova ativa (Baixo)
- G:322-325: uma sessão `expired` (inclusive supersedida) vira `succeeded`, mas a sessão ativa que a substituiu continua `open`. O cliente pode pagar de novo; o segundo pagamento cai em `exceeds_balance` + `duplicate_charge` (G:300-305): o razão fica correto, mas há dinheiro capturado a reembolsar.
- Correção: ao registrar, expirar as outras sessões ativas do recebível e devolver `superseded_external_id` para expirar no provedor. Teste em falta.

### B4. Idempotência de `payment_session_create` (Baixo)
- G:143-149 devolve a sessão da mesma chave mesmo `expired`/`superseded`/`failed`. O chamador tem de olhar `state` antes de reutilizar a URL.
- Mesma chave para recebíveis diferentes em paralelo: locks diferentes, e o segundo `insert` sai como `unique_violation` cru (`payment_sessions_idempotency_uniq`) em vez de `payment_session_idempotency_conflict`. O mapeamento de erros da app precisa cobrir isso.

### B5. Premissa de payload sem PII não é imposta pelo banco (Baixo)
- O contrato G:10-20 (payload normalizado) contradiz o cabeçalho do L18 (L18:20-21, "raw payload may hold e-mail"). A garantia está só no L21.
- `reason` livre vai para `last_error` (G:447, 100 chars). `details` das exceções carregam só refs/valores (G:274-277, G:418-420): ok. `method_detail` é filtrado (G:42-54) e o CHECK do L18 o reforça.
- Correção: alinhar o comentário do L18 num doc (sem editar a migração) e, opcionalmente, um CHECK de chaves de topo do payload.

### Info
- **Grants:** os cinco RPCs são só `service_role`. Os helpers internos estão revogados também de `service_role` (G:640-652), exceto `payments_method_detail_sanitize` (G:639, puro, inofensivo) e `payments_gateway_refund_guard` (G:651, função de trigger, não chamável). Todas as `security definer` têm `set search_path = public` com tabelas qualificadas. As três funções SQL sem `search_path` (G:42, G:73, G:342) não são definer: ok.
- **F6 `payments_c_gateway_refund_trg` (G:555-584):** correto. Exige original `receipt` de gateway, não estornado, mesmo recebível/provedor/moeda; o limite do razão exclui refunds estornados. Não soma `payment_refunds` abertos, o que é certo (o movimento materializa um deles; somar contaria duas vezes). Ordem alfabética no INSERT: `payments_a_currency_guard_trg` → `payments_b_currency_match_trg` → `payments_c_gateway_refund_trg`. `payments_immutable_trg` é só UPDATE/DELETE (payments.sql:86-88), sem interação. Pega o lock do recebível, então serializa com `refund_payment` e `payment_refunds_guard`.
- **`payment_disputes_guard` (G:588-623) vs L18:461-495:** corpo idêntico; a única diferença é o `for update` do recebível em G:599 (B-d). Ramo UPDATE e transições preservados.
- **Para o L20:** ao atualizar `payment_refunds` (lock da linha) e depois inserir o movimento (lock do recebível pelo F6), travar o recebível **antes** da linha de refund, para manter a ordem recebível → filhos.
- **Idempotência por evento:** `for update` em G:463 serializa dois workers; o segundo relê `processed/ignored` e devolve `replayed`. Por pagamento: o lock do recebível serializa e G:265/G:314 deduplicam. Sessão já `succeeded` com outra referência gera `duplicate_charge` (G:292), não dinheiro em dobro. Testado por reexecução (T:205-215), não por concorrência real (declarado em T:3-4).
- **Subtransação:** `processing` e `attempts+1` ficam fora do bloco (G:472-474) e sobrevivem; efeitos de `apply`, incluindo o bind de `external_id` (G:372), são desfeitos. `processing` nunca é commitado pelo L19, então o ramo de G:531 é só defensivo.
- **Fora de ordem:** `succeeded` é terminal para eventos (G:399-405). Sucesso depois de `failed/canceled` registra o dinheiro com `late_payment` e a sessão fica como está (L18 não permite `failed>succeeded`). Falha transitória de um sucesso seguida de `session.expired` produz um `late_payment` espúrio na nova tentativa: aceitável, mas documentar.

## Testes `L19.sql`

- **Falham quando devem:** sim. `pg_temp.ok/expect` levantam exceção; o handler final (T:412-413) só engole o marcador; com `ON_ERROR_STOP` o psql sai com erro. Tudo em `rollback`. T:79 altera eventos pré-existentes, mas dentro do rollback.
- **Fragilidades:** `expect` compara substring (T:13). `'refund_exceeds'` passaria com o futuro `refund_exceeds_after_adjustment` (L20). T:381 `picked >= 2` é fraco, mas é compensado por T:382-383.
- **Lacunas (adicionar):** sessão `processing` presa (M1); evento esgotado sem exceção (M2); `livemode_mismatch` em `payment.processing/failed`; sessão supersedida recebendo pagamento tardio e a sessão nova continuando ativa (B3); sucesso depois de sessão `failed` (estado fica `failed`, `late_payment`); ramos do F6: original estornado, provedor diferente, moeda diferente, `receivable_received - amount < 0` isolado do limite do razão; ramo UPDATE de `payment_disputes_guard` (regressão); `payment_session_attach(p_failed => true)`; `session_not_found` para `expired/failed`; varredura pegando `processing` (forçar `received>processing` via UPDATE). Concorrência real (dois workers, duas varreduras) exige ambiente isolado e autorização.
