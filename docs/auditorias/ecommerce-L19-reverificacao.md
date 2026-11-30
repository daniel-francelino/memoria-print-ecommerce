# Reverificação L19 (correção 1): integridade e financeiro

Data: 2026-11-27. Escopo: `supabase/migrations/20261203000100_gateway_functions.sql` (**G**), `supabase/migrations/20261203000200_payments_effect_sign.sql` (**S**) e `supabase/tests/L19.sql` (**T**). Os achados de origem estão em `ecommerce-L19-code-review.md` (CR), `ecommerce-L19-financeiro.md` (FA), `ecommerce-L19-integridade.md` (DI) e DI-33 (`docs/espacos/ecommerce-decisoes-implementacao.md:52`).

Método: só leitura. Nada foi executado: nem SQL, nem `L19.sql`, nem concorrência. Tudo o que depende de execução está marcado como hipótese.

## Veredito

**Aprovado com ressalvas.** Não há achado bloqueante para fechar o L19. As correções F1, F2, F3, F4, F7, DI-33, M1, CR-alto/médio e B1/B2/B4/B5 (DI) estão corretas na leitura. Ficam dois médios novos, R1 e R2, que precisam ser corrigidos **antes de o `gateway_events_sweep` entrar no L22**. Ficam também baixos e lacunas de teste.

## Conferência item a item

| # | Item | Resultado | Evidência |
|---|---|---|---|
| 1 | Sintaxe plpgsql | OK. `get stacked diagnostics`, `select ... where false` para anular o registro, `make_interval(mins/secs)` e `1 << n` estão corretos. `ON CONFLICT (provider, external_ref) where external_ref is not null` casa com o índice parcial `payments_provider_ref_uniq` (money_currency.sql:38-39). `ON CONFLICT (dedupe_key)` casa com `payment_exceptions_dedupe_uniq` (L18:236). | G:199-212, G:380, G:472, G:610 |
| 1 | CHECK de sinal contra linhas legadas | OK. `payments_record` grava receipt com `effect = amount` (payments.sql:263). `refund_payment` grava `-p_amount` (payments.sql:347; L18:851). `reverse_payment` grava `-orig.effect_cents` (payments.sql:381; L18:900): reversal de recibo dá `-amount`, reversal de refund dá `+amount`, e os dois passam em `abs(effect)=amount`. Reversal de reversal é bloqueado (payments.sql:368). `payments_record_gateway` grava `effect = amount` (G:377). As inserções diretas em L14/L18/L19 também obedecem. Colunas `not null`, então o CHECK nunca dá NULL. | S:16-20 |
| 2 | F1: exceção aberta trava sessão | OK para exceções ligadas a sessão do recebível. A checagem acontece sob o lock do recebível, depois do replay idempotente. Lacuna em R3. | G:172-178; T:264-269, T:307-308 |
| 3 | F2: `paymentId` obrigatório | OK. Sem `paymentId`: `unknown_event`, nada gravado, sem fallback. A chamada direta exige `external_ref` não vazio. | G:530, G:546-552, G:321; T:417-426 |
| 4 | DI-33: excesso grava + `duplicate_charge` | OK. O pré-check por `(provider, external_ref)` vem **antes** das checagens de valor e moeda (G:336-343): o replay é `duplicate`, nunca um segundo recibo. Há `ON CONFLICT` para corrida. A exceção é deduplicada por `duplicate_charge:provider:ref` (G:400-402). Segunda confirmação: a sessão `succeeded` não muda (G:392) e `v_late` é falso. Divergência de valor ou moeda continua sem gravar (G:350-361), como pede a DI-33. | G:367-403; T:295-308, T:459-465 |
| 4 | F6 não rejeita o excedente | OK. O trigger só dispara com `kind='refund' and source='gateway'` (G:727). Os triggers de INSERT em `payments` (moeda a/b) não olham valor. O limite de saldo do manual mora em `payments_record` (payments.sql:268), não em trigger. | G:725-728 |
| 5 | F4: sucessoras expiradas | OK. `created/open` passam a `expired`, e os `external_id` são devolvidos em `expired_sessions` para expirar no provedor. Uma sucessora em `processing` abre `duplicate_charge` na própria sucessora. | G:405-419; T:428-440 |
| 6 | F7: sessão por `paymentId` | OK. Busca via `payment_gateway_events.payment_id/session_id` e trava com `payment_session_lock` (recebível → sessão). Um segundo evento sem `sessionId` vira `duplicate` pelo pré-check, não `orphan`. Ressalva B-c. | G:460-466, G:470; T:441-445 |
| 7 | M1: `expire_stale` | OK. Pega candidatos sem lock e **reconfere o estado após o lock** (G:281-282). `processing>expired` é válido (L18:318). Abre exceção deduplicada por sessão. Parâmetros limitados. | G:261-291; T:559-577 |
| 7 | M2: esgotados e livemode | Parcial (ver R1). Livemode em `payment.succeeded` abre exceção (G:499-508). O teto é `least(p_max_attempts, 10)`. | G:653, G:682-692 |
| 7 | M3: subtransação por evento | Parcial (ver R2). Cada evento roda num bloco com `exception` (G:668-672) e o lote é ≤ 20 (G:652). O cabeçalho foi corrigido (G:47-51). | — |
| 7 | B1 (DI) | OK. O fallback do `ON CONFLICT` revalida recebível e `kind`. | G:382-389 |
| 7 | B2 (DI) | OK. Ramo por referência aceita `v_sid` nulo (G:458) e reconfere `external_id` depois do lock (G:471-474). | — |
| 7 | B4 (DI) | OK. `unique_violation` em `payment_sessions_idempotency_uniq` vira `payment_session_idempotency_conflict`. Outras violações são relançadas. | G:206-211 |
| 7 | B5 (DI) | OK como documentação: contrato do payload sem raw (G:11-13). O banco não impõe a regra (aceito). | — |
| 7 | CR alto/médio | OK. A s7b é anexada antes de ir a `processing` (T:196-197). Sessão sem `external_id` vira `payment_session_not_attached` (G:363-365) ou `ignored session_not_attached` (G:515-517) / `unrecordable` (G:546). | T:467-485 |
| 8 | Ordem de locks | Sem ciclo nos caminhos de evento único. Ordem: evento → recebível → sessão → sessões irmãs → `payments`/exceções. `create`, `attach`, `record` e `expire_stale` seguem recebível → sessão, como `payments_record`, `refund_payment`, `reverse_payment`, F6 e o guard de disputa. Ressalvas de varredura concorrente em R2. | G:97-109, G:158, G:189-191, G:587 |
| 9 | Grants e `search_path` | OK. Toda função `security definer` nova tem `set search_path = public`: G:75, 98, 123, 229, 265, 305, 442, 482, 577, 633, 700, 733, 770. As SQL sem `search_path` (G:58, 89, 433) não são definer e só usam builtins. `expire_stale` tem revoke de public/anon/authenticated e grant **só** para `service_role` (G:804-805). Os helpers internos estão revogados também de `service_role` (G:784-796). `payments_method_detail_sanitize` continua executável por `service_role`: é pura e inofensiva. | — |
| 10 | Testes falham quando devem | Sim. `ok`/`expect` levantam exceção. O handler final só engole o marcador (T:597-599). O psql com `ON_ERROR_STOP` sai com erro e o `rollback` desfaz tudo. Ressalvas em T-1 a T-4. | — |

## Achados

### R1. Médio: o laço de esgotados para de abrir exceções depois de 50 eventos (M2 incompleto)
- G:682-686 seleciona `state='failed' and attempts >= v_max order by received_at limit 50`. O evento esgotado continua `failed` para sempre: nenhuma transição o tira dali, e `failed>ignored` existe mas não é usada.
- Assim, cada varredura relê os **mesmos 50 mais antigos**. O dedupe evita duplicar, mas o 51º esgotado em diante **nunca recebe exceção**. Um `payment.succeeded` com dinheiro real volta a sumir sem alerta, que é exatamente o que M2 queria evitar.
- Correção: filtrar `and not exists (select 1 from payment_exceptions x where x.dedupe_key = 'event_exhausted:' || e.id)`, ou marcar o evento como `ignored` com motivo `exhausted` depois de abrir a exceção.
- Teste: 51 eventos esgotados geram 51 exceções.

### R2. Médio: a varredura ainda segura locks até o fim, e as etapas finais ficam fora de subtransação (M3 parcial)
- Os locks pegos numa subtransação que terminou bem passam para a transação de cima. O bloco por evento (G:668-672) **não** solta os locks de recebível e sessão antes do fim da varredura. O que realmente limita o problema é o lote ≤ 20.
- `payment_session_expire_stale()` (G:694) e o laço de esgotados (G:682-692) rodam **fora** de subtransação, depois de a varredura já segurar até 20 recebíveis. Um erro ali, incluindo um `deadlock_detected` com outra varredura ou com um `gateway_event_process` que trave um evento esgotado `FOR UPDATE` (o FK `payment_exceptions.event_id` pede `FOR KEY SHARE` nesse evento), aborta a varredura inteira. Todos os eventos já processados no lote voltam ao estado anterior. Não se perde dinheiro (tudo é idempotente e será reprocessado), mas há trabalho perdido e latência. Hipótese, não executada.
- Duas varreduras concorrentes que toquem R1 e R2 em ordem inversa: o deadlock cai dentro da subtransação de `gateway_event_process` (G:600-605), o evento vítima vai para `failed` com backoff e a outra varredura segue. Recuperável, mas gera tentativas falsas.
- Correção: `pg_try_advisory_xact_lock(<const>)` no início da varredura (só uma por vez; a outra sai com `picked=0`), e `begin ... exception` em volta de `expire_stale` e do laço de esgotados. Ou, como diz G:50-51, o worker do L22 chama `gateway_event_process` por evento e `expire_stale` numa RPC separada.

### R3. Baixo/Médio: a trava do F1 não vê exceções de dinheiro sem `session_id`
- Um `payment.succeeded` que esgota tentativas abre `unknown_event` com `v_e.session_id` (G:689). Esse valor é nulo, porque o evento `failed` nunca grava `session_id` (G:608-611). Então a exceção não bloqueia nova sessão (G:172-176) e o cliente pode pagar de novo enquanto o primeiro dinheiro está preso.
- O mesmo vale para `orphan_payment` e livemode, mas nesses casos a sessão é desconhecida por definição.
- Correção: no esgotamento de `payment.succeeded`, resolver a sessão sem lock por `refs.sessionId` ou `reference.id` e gravar `session_id` na exceção.

### Baixos
- **B-a, teto de tentativas só por cima.** `least(p_max_attempts, 10)` deixa o chamador **baixar** o teto (T:411 usa 2). Com isso abre-se `event_exhausted` cedo para um evento que outra varredura ainda vai tentar e talvez concluir, e a exceção fica aberta à toa. Fixar 10 ou ignorar o parâmetro.
- **B-b, sinal da reversal.** O CHECK aceita reversal com qualquer sinal (`abs`, S:20). Não garante que o sinal seja o oposto do original: isso exige trigger. Os escritores atuais obedecem. Também não há teste de reversal com `abs(effect) <> amount`.
- **B-c, F7 depende do evento.** Recibo gravado por chamada direta (sem evento) não tem ligação `payment_gateway_events.payment_id`. Um evento posterior sem `sessionId` vira `orphan_payment`. Alternativa: procurar em `payments` por `(provider, external_ref)` e usar a sessão ativa ou mais recente do recebível.
- **B-d, aplicação remota de S.** `add constraint ... check` valida a tabela inteira sob `ACCESS EXCLUSIVE`. A pré-consulta do cabeçalho (S:9-14) está correta e deve ser obrigatória. Alternativa: `not valid` + `validate constraint` para reduzir o lock.
- **B-e, `effective_date = current_date`** (G:377, B1 do FA). Continua aberto, já registrado como [confirmar] fuso e data contábil. B2 do FA (dedupe do órfão) ficou resolvido com `coalesce(v_ref, event_id)` (G:534). B3 do FA ficou mitigado por M2 (vira exceção ao esgotar).
- **B-f, migração editada.** G já estava no commit 7019b17 e foi editada. A DI-33 autoriza isso porque o arquivo nunca foi aplicado. Se tiver sido aplicado em algum ambiente, a correção tem de virar migração nova (CLAUDE.md §3).

### Financeiro (DI-33)
- Gravar o excesso é coerente: `receivable_balances` passa a `refund_pending` / `to_refund_cents` (payments.sql:110-111), e o reembolso do L20 terá o `original_payment_id` que hoje faltava (FA F1).
- Recebido ≠ receita: relatórios que somam `effect_cents` (reports.sql:197-200) mostram o excesso como caixa recebido, o que está correto para caixa. O tratamento contábil (crédito do cliente ou receita, IVA) segue **[confirmar com contador]** (DI-33, [confirmar] b).
- Sem dupla contagem: um recibo por `external_ref`, uma exceção por `external_ref`, e a sessão não muda de estado na segunda confirmação.
- Ficam abertos (não são desta correção): F5 (taxa Stripe), F6 (para o L20), e o alerta ou bloqueio no `payments_record` manual com exceção aberta (deslocado para L20/L23, conforme `ecommerce-progresso.md`).

## Testes (`L19.sql`)

- **T-1, trigger desligado (T:568-571).** Roda dentro do `begin`/`rollback` do script (T:5, T:602): o `disable` é desfeito mesmo se o teste falhar no meio. Não há eventos de trigger pendentes em `payment_sessions` (FKs imediatas; o único trigger `deferrable` é de `role_actions`). Exige ser dono da tabela, e o script roda como owner.
  - Custo: `ALTER TABLE ... DISABLE TRIGGER` pega `SHARE ROW EXCLUSIVE` em `payment_sessions` até o `rollback`. Num banco com tráfego, isso bloqueia toda escrita em sessões (checkout e webhook). Enquanto espera o lock, fica na fila e trava também quem vem depois.
  - O cabeçalho "touches nothing" (T:1) engana: o script também pega locks de linha em dados pré-existentes (T:87, varreduras, `expire_stale`).
  - Recomendação: evitar o DDL. O guard de INSERT aceita `created_at` no passado (L18:294-300; só exige `state='created'`, e o CHECK só exige `expires_at > created_at`). Basta inserir a sessão com `created_at = now() - 3 days` e `expires_at = now() - 2 days`, depois `attach` e o evento `payment.processing`. E declarar no cabeçalho: "só em banco local ou isolado".
- **T-2, dados pré-existentes.** T:573 (`expired = 1`) e T:581 falham, ou seja, falso negativo e não falso positivo, se o banco já tiver sessões `processing` vencidas ou mais de 50 eventos esgotados (R1). T:87 neutraliza `received`/`failed` mas não `processing`.
- **T-3, grants.** As listas T:114-136 não incluem `payment_session_expire_stale` (deve ser só `service_role`) nem `gateway_event_lock_session` na checagem de `public`. Uma regressão de grant nessas funções passaria despercebida.
- **T-4, lacunas.**
  - Sessão irmã em `processing` recebendo `duplicate_charge` (G:411-414).
  - Replay do evento de excesso sem gerar uma segunda exceção ou um segundo recibo.
  - 51 eventos esgotados (R1).
  - Reversal com sinal ou valor errado (B-b).
  - Caminho de corrida do `ON CONFLICT` (G:382-389) e do `unique_violation` (G:206-211), exercidos só por concorrência real. Exigem ambiente isolado e autorização.

## Antes do L22
R1 e R2 corrigidos, T-1 trocado por inserção com `created_at` no passado, e T-3 ampliado.
