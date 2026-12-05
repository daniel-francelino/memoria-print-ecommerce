# Reverificação L18 · correção 1 (financeiro + integridade)

Data: 2026-11-27 · Escopo: `supabase/migrations/20261202000100_payment_gateway_tables.sql` (M) e `supabase/tests/L18.sql` (T), contra `ecommerce-L18-financeiro.md`, `ecommerce-L18-integridade.md` e DI-31/DI-32 (`docs/espacos/ecommerce-decisoes-implementacao.md:50-51`).
Método: só leitura. **Nada foi executado** (nem migração nem T). O comportamento em runtime foi inferido do SQL.

## Veredito

**Reprovado, com correção pequena.** Todos os itens pedidos conferem. Mas há um achado novo (R1) no mesmo padrão do F1: o bloqueio por disputa em `refund_payment` só vale num ramo e some quando se passa `p_original`. Corrigido o R1, aprovo. R2 e R3 podem ir para o L19/L20, desde que fiquem registrados.

## Itens confirmados

| Item | Evidência | Situação |
|---|---|---|
| F1: teste de líquido manual nos dois ramos | M:844-848 fora do `if/elsif`; T:183-188 (reembolso ligado depois de um sem vínculo é recusado) | ok |
| F2: reverter recebimento manual | M:888-897 (`manual_net − amount ≥ 0` e recusa com reembolso ligado não revertido); T:176, 189, 192 | ok |
| F3/DI-31: mesma fórmula | guard M:411-417 `new + abertos ≤ greatest(recebido − devido, 0)`; `refund_payment` M:813-818 `p ≤ greatest(...) − abertos`. Como p > 0, as duas são equivalentes | ok |
| Abertos contados igual | o predicado é idêntico em M:413 e M:815 (`requested`, `pending`, `succeeded` sem `payment_id`) | ok |
| Limite por original (gateway) | M:418-426 (abertos + livro não revertido + novo ≤ original) | ok |
| Locks / deadlock | os dois caminhos travam primeiro `receivables … for update` (M:394, M:802; `reverse_payment` em M:880). Depois só há leituras e FK `KEY SHARE`, que são compatíveis. Não há ordem invertida. Em READ COMMITTED, cada instrução plpgsql volátil tira snapshot novo depois da espera, então as somas veem o commit concorrente | ok |
| DI-32: `refund_blocked_dispute` | guard M:407-410 (`needs_response`/`under_review`/`lost`); `refund_payment` M:829-841; código mapeado em `src/lib/shared/auth/errors.ts:388` | ok, com ressalva R1 |
| Disputa `won` não bloqueia | o estado fica fora da lista; T:444-446 aceita um reembolso depois de `won` (falharia se `won` bloqueasse) | ok |
| Disputa não grava em `payments` | T:404-409; kinds `dispute_open`/`dispute_lost` em M:219 | ok |
| Estado inicial `requested` | M:391; T:326-331 | ok |
| `external_ref` no vínculo | M:451; T:370 (mesmo valor e original, ref diferente: recusado) | ok |
| M4: `claim_token` | M:262, 272, 666; `jobs_complete`/`jobs_fail` exigem o token (M:687, 715); grants com a nova assinatura (M:951-954); `database.types.ts:8796-8818` tem `p_token`; T:491-547 | ok |
| Assinaturas | `jobs_complete`/`jobs_fail` não existem em migração anterior (o L18 nunca foi aplicado), então `create function` sem `drop` está correto. `refund_payment`/`reverse_payment` usam `create or replace` com assinatura e retorno idênticos a `20261005000900_payments.sql:292,354`. O ACL é preservado e reafirmado em M:960-961 | ok |
| M5: redação | `jobs_redact` só em `done`/`dead` (M:747); guard M:539-546 + `jobs_redacted_check`; `payment_exception_redact` só em `resolved` (M:767), e o guard M:509-519 impede mudar a decisão junto. T:529-535, 459-469 | ok, com ressalva B-a |
| M6: `dead>queued` removido | M:549-550; o claim filtra `attempts < max_attempts` em todos os estados (M:658); lease vencida no limite vira `dead` (M:649-652, `running>dead` permitido). T:518-519, 548-551 | ok |
| M1: `processing>received` removido | M:371-373; T:298-299. A recuperação passa por `failed` | ok, com risco residual B-b |
| B3: 12+ dígitos | M:49 (ignora espaço e hífen); `last4` restrito a `^[0-9]{4}$`; valores legítimos (`visa`, `PT`, `apple_pay`, `credit`) passam (T:103-104); vazio é recusado (M:48, T:143-146) | ok |
| Sintaxe | não encontrei conflito de nome entre variável e coluna nas funções plpgsql. `make_interval(secs => bigint)` usa cast implícito. `return query` com `j.*` casa com `setof jobs` | ok (só leitura) |

## Achados

| # | Sev. | Onde | Achado | Correção |
|---|---|---|---|---|
| R1 | **Alta** (bloqueia) | M:820-842 | O bloqueio por disputa no reembolso manual depende do ramo. Sem `p_original`, o bloqueio vale para o recebível inteiro (M:839-841). Com `p_original` (que é sempre manual, por M:826), a checagem (M:829-832) procura disputa no próprio original manual. Como `payment_disputes_guard` (M:468) só aceita recebimento de gateway, essa checagem é código morto. Exemplo: devido 5.000, manual 4.000, gateway 6.000, disputa aberta ou perdida sobre o gateway. `refund_payment(r, 4000, …, p_original = man)` passa, e `refund_payment(r, 4000, …, null)` é recusado. O cliente recebe de volta 4.000 em dinheiro e ainda tem a disputa de 6.000, sem nada no livro. É o mesmo padrão do F1. | Tirar a checagem do `if` e aplicar ao recebível nos dois ramos (a consulta de M:839-840). Teste: o mesmo cenário de T:439, mas com `p_original = man`. |
| R2 | Média | gateway guard M:407-410 | No gateway, o bloqueio é por pagamento. Um reembolso de **outro** recebimento gateway do mesmo recebível passa com disputa aberta. Como a Stripe retira o dinheiro na abertura e a disputa não entra no livro (DI-32), o "a reembolsar" fica superestimado. | [decisão PO/financeiro] Bloquear por recebível, como em R1, ou descontar as disputas abertas/perdidas do limite. Se a decisão for manter por pagamento, registrar no DI-32. |
| R3 | Média | M:884-898 e DI-31(c) | `reverse_payment` de recebimento manual não considera os reembolsos gateway abertos. Exemplo: manual 1.000, gateway 3.000, devido 2.000, gateway aberto 2.000. A reversão passa, sobra "a reembolsar" 1.000 contra 2.000 abertos, e o reembolso Stripe deixa o recebível devendo. É o mesmo invariante do DI-31(c) (`refund_exceeds_after_adjustment`), que também **não existe** em nenhuma migração. Também falta o teste (e) do DI-31, "ajuste sobre reembolso aberto". | No L19/L20, antes de ligar a criação de reembolso: em `reverse_payment` (recebimento) e em `receivable_set_due`, exigir `recebido' − devido' ≥ abertos`. Testar os dois casos. |
| B-a | Baixa | M:539-546, M:509-519 | Os guards aceitam a redação por UPDATE direto do `service_role` em qualquer estado. A restrição a terminal/`resolved` vive só nas funções. | Opcional: repetir no guard (`old.state in ('done','dead')` / `old.state = 'resolved'`). |
| B-b | Baixa | M:371-373 | `processing>failed` continua sem dono nem lease, então outro processo pode reabrir um evento que ainda está rodando. Isso só é seguro se o L19 processar o evento numa transação única (M1, opção a). | Fixar a opção a no L19. |
| B-c | Baixa | M:49 | Outros separadores (`.`, `/`, `_`) escapam do `[0-9]{12,}`. | Opcional: `regexp_replace(v, '[^0-9]', '', 'g') ~ '[0-9]{12,}'`, que continua sem afetar marca/país/carteira. |
| B-d | Baixa | `refund_payment` sem lock em `payment_disputes` | Uma disputa gravada ao mesmo tempo que um reembolso manual não é serializada (o insert da disputa não trava o recebível). | Aceitável (a disputa é fato do provedor). O L19 deve criar a exceção `dispute_open` e conferir reembolsos posteriores. |

## Os testes falham quando devem?

- O mecanismo está correto. `expect` relança um erro diferente do esperado e levanta "got none" fora do bloco capturado (T:8-16). O handler final só engole o marcador (T:660-661), e `ON_ERROR_STOP` encerra.
- As asserções que antes eram vazias estão corrigidas. Em T:379-386 (851/850/1) e T:389-401 (2001/1500/501/500/1), cada valor só passa ou falha se a regra estiver certa. Exemplo: se o `failed` contasse, os 850 de T:382-383 falhariam.
- A ordem das checagens no guard (disputa antes do limite) faz T:421 e T:429 falharem caso o bloqueio por disputa seja removido: o erro passaria a ser `refund_exceeds`.
- **Caso `role_actions` (T:605-626):** ele falha quando deve, se rodar. Se a política de eventos/exceções/jobs usasse `payments.view`, `vis = 0` falharia, e se a leitura por `payments.view` quebrasse, `vis >= 3` falharia. O `delete`/`insert` passam pelos guards (o papel não é de sistema e `payments.view` não é `admin_only`). O gatilho de dependências é `deferred` e nunca dispara, por causa do rollback. A auditoria grava `actor_id` sem FK. **Mas o caso é pulado com `raise notice`** quando não existe perfil aprovado de papel não-sistema, e esse é o estado comum de um banco recém-criado (só `admin`). Nesse cenário o teste não prova a separação de leitura. Correção sugerida: criar dentro da transação um papel e um perfil próprios (inserindo em `auth.users`), ou trocar o `notice` por falha.
- Falta teste para R1 (reembolso manual com `p_original` e disputa aberta), R2 e R3/DI-31(c).

## Correção mínima para aprovar

R1: mover a checagem receivable-wide de M:839-841 para fora do `if p_original` e acrescentar o caso em T. R2 e R3 ficam como pendência registrada para o L19/L20.
