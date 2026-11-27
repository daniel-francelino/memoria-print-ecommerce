# Integration review: L17, `src/lib/shared/payments/**` (gateway Stripe e fake)

Revisão independente, somente leitura. Data da consulta às fontes oficiais: 2026-11-27. Nada foi executado (sem testes, sem rede além da leitura de docs.stripe.com).

**Veredito:** Bloqueado (1 bloqueador funcional, simples de corrigir; verificação de assinatura aprovada).

## Contrato verificado

| Item | Resultado | Fonte |
|---|---|---|
| Cabeçalho `Stripe-Signature`: entradas `t`, `v1` (repetível), `v0` (sandbox, ignorar), debug `secret/destination/payload` (não cobertos pelo HMAC), aceitar entradas desconhecidas | Conforme `signature.ts:40-61` | <https://docs.stripe.com/webhooks/signatures.md> |
| `signed_payload = t + "." + corpo bruto`; HMAC-SHA256 com o segredo `whsec_...` como chave; hex; comparação em tempo constante contra todo `v1`; depois checar tolerância; tolerância 0 proibida; padrão das bibliotecas 5 min | Conforme `signature.ts:81-126` (compara todos os segredos e candidatos sem retorno antecipado; recência só depois do match; `\|diff\|` cobre futuro) | idem |
| Rotação: um `v1` por segredo ativo, até 7 dias | Conforme (lista de 1 ou 2 segredos) | idem |
| Nomes de evento `checkout.session.completed/expired/async_payment_succeeded/async_payment_failed`, `payment_intent.payment_failed`, `charge.refunded`, `charge.refund.updated`, `refund.created/updated/failed`, `charge.dispute.created/updated/closed` | Todos existem; `data.object`: sessão, PaymentIntent, charge, refund, dispute respectivamente | <https://docs.stripe.com/api/events/types.md> |
| Ordem e duplicidade: sem garantia de ordem, não usar `created`, deduplicar por id do evento | Conforme com o contrato (o dedupe é do chamador) | webhooks/signatures.md |
| Versão `2026-11-18.endive` | **Existe e é a atual** ("The current version is 2026-11-18.endive"). Primeira versão Endive: `2026-09-30.endive` | <https://docs.stripe.com/api/versioning> e <https://docs.stripe.com/changelog/endive.md> |
| Idempotency-Key: POST aceita; até 255 caracteres; v1 guarda a primeira resposta (inclusive 500); mesmos parâmetros exigidos; chave expira após 24 h; erro de validação ou conflito com requisição concorrente **não** é salvo e pode ser repetido | `assertIdempotencyKey` conforme; tratamento do 409 diverge (M2) | <https://docs.stripe.com/api/idempotent_requests.md> |
| `expires_at`: de 30 min a 24 h após a criação | Não validado no código (M1) | <https://docs.stripe.com/api/checkout/sessions/create.md> |
| `client_reference_id` máx. 200; `customer_email` máx. 800; `locale` é enum fechado (`pt`, `pt-BR`, `en`, `en-GB`, `fr`, `fr-CA`...); `line_items` máx. 100 em payment | Sem guardas (B1, M3, B-baixa) | idem |
| `payment_method_types` na criação de sessão | **Removido na `2026-09-30.endive`: enviar devolve 400.** Substitutos: `allowed_payment_method_types` (filtro) e `excluded_payment_method_types` | <https://docs.stripe.com/changelog/endive/2026-09-30/remove-payment-method-types-checkout-sessions.md> |
| Chaves `rk_` (restritas) recomendadas para servidor; `sk_` "não recomendado para novos usos" | Conforme a decisão `rk_` | <https://docs.stripe.com/keys.md> |
| Criar refund: `payment_intent` + `amount` + `metadata` | Conforme `requests.ts:89-102` | <https://docs.stripe.com/api/refunds/create.md> |
| Campos de refund (`status` enum, `payment_intent` anulável) e de dispute (`amount`, `currency`, `charge`, `payment_intent`, `status`) | Não verificados campo a campo (a página do objeto não foi lida) **[confirmar]** | pendente |

## Testes de assinatura: não circulares

- `signature.test.ts` gera cabeçalhos com `independentV1` (`test-helpers.ts:8-12`), que usa `createHmac` de `node:crypto` com `Buffer`, implementação diferente de `crypto.subtle` do código. O teste "matches an independently computed vector" (`signature.test.ts:41-44`) compara as duas. Aprovado.
- Os casos negativos (v0, comprimento, `t` duplicado, corpo re-serializado, chave decodificada de base64, UTF-8 multibyte, rotação, fronteira ±300 s) têm entradas independentes. Aprovado.
- Única circularidade: `fake.test.ts:113` assina com `signFakeWebhook`, que chama `computeStripeSignature` (`fake/index.ts:38-45`). Aceitável porque esse teste cobre o fake, não o algoritmo, e a correção do algoritmo está provada em `signature.test.ts`.
- Limite: o vetor "independente" é um HMAC calculado localmente, não um vetor publicado pela Stripe (a doc não publica segredo e corpo juntos). Prova a conformidade com o algoritmo documentado, não com um exemplo oficial. Risco baixo.

## Bloqueadores

**B1. `payment_method_types` é enviado e a API fixada o rejeita com 400.**
- Evidência: `requests.ts:82-85` envia `payment_method_types[i]`; `endpoints.ts:5` fixa `2026-11-18.endive`; `stripe-gateway.test.ts:107` afirma o parâmetro (o teste consagra o defeito). Doc: o parâmetro foi removido na `2026-09-30.endive` e devolve 400.
- Risco: toda criação de checkout com `allowedMethods` não vazio falha (o desenho de métodos por mercado depende disso). Não perde dinheiro, mas nenhuma venda com método restrito é possível; o fake não tem esse comportamento e mascara o erro.
- Correção: trocar por `allowed_payment_method_types[i]` (filtro que não falha quando um método é incompatível com moeda ou valor; a sessão devolve o subconjunto efetivo em `payment_method_types`) ou por `excluded_payment_method_types`. Atualizar `stripe-gateway.test.ts:107,148`. Decidir (item de produto): lista vazia = métodos dinâmicos do Dashboard. Registrar o efeito: como o filtro é silencioso, o servidor deve ler `payment_method_types` da resposta e conferir que o método esperado do mercado ficou disponível.

## Alta

**A1. Falha de mapeamento após assinatura válida descarta o evento antes de gravá-lo.**
- Evidência: `stripe-gateway.ts:242-256` e `fake/index.ts:164-178` juntam verificar e mapear; `events.ts:101,143,165,177,186,212,263` lançam `PayloadInvalid` para moeda fora da allowlist, enum novo em `payment_status` (`events.ts:48`), campos ausentes.
- Risco: o contrato exige gravar o evento com id único **antes** de processar. Um evento autêntico com moeda fora de EUR/USD/GBP/BRL (disputa, reembolso) ou com um valor de enum novo da Stripe vira 4xx, a Stripe repete por até 3 dias e o evento nunca fica gravado nem aparece como exceção. Perda silenciosa de estorno ou disputa.
- Correção: separar `verifyWebhook` (assinatura mais envelope: id, type, created, livemode, raw) de `mapEvent`; o chamador grava e depois mapeia. Falha de mapeamento deve virar `kind: "ignored"` (ou `malformed`) com `raw` preservado e alerta, nunca exceção que impeça o 2xx. Só assinatura e envelope inválidos devolvem 4xx.

**A2. `payment_intent.payment_failed` mapeia para `payment.failed` terminal.**
- Evidência: `events.ts:235-236,163-172`. O contrato (fluxos §6.1, linha 175) não lista esse evento.
- Risco: na Checkout Session o cliente pode tentar de novo com outro cartão depois de uma recusa; o mesmo PaymentIntent pode ficar `succeeded` depois. Se o consumidor tratar `payment.failed` como terminal, cancela o pedido e depois recebe `payment.succeeded` (estado regride ou vira `late_payment`). Para cartões é o caso comum.
- Correção: remover esse evento do mapeamento (a sessão expira por `checkout.session.expired`; falha assíncrona vem por `async_payment_failed`) ou emitir um `kind` não terminal (`payment.attempt_failed`) sem efeito de estado. Confirmar com o dono do fluxo (fluxos §5.3).

## Média

**M1. `expires_at` sem guarda da janela de 30 min a 24 h.**
- Evidência: `requests.ts:57-58` só exige inteiro positivo. DI-12 fixa expiração de 30 min, exatamente o mínimo.
- Risco: `expiresAt = agora + 30 min` calculado antes do envio chega com menos de 30 min e dá 400 (intermitente). Na repetição com a mesma chave de idempotência o `expires_at` tem de ser idêntico, senão a Stripe devolve erro de parâmetros diferentes.
- Correção: usar margem (ex.: 31 min), validar `[30 min, 24 h]` com um relógio injetado, e fixar `expiresAt` uma vez por tentativa persistida (repetir com o mesmo valor).

**M2. HTTP 409 mapeado sempre para `IdempotencyConflict` não repetível.**
- Evidência: `errors.ts:60` (`status === 409 || idempotencyError`), `stripe-gateway.ts:141-147`.
- Risco: segundo a doc, conflito com requisição concorrente em execução não é salvo e pode ser repetido; parâmetros diferentes com a mesma chave é `idempotency_error` (tipicamente 400). Tratar o 409 como definitivo marca como falha uma sessão que o retry resolveria, e o chamador pode criar outra chave (risco de segunda sessão para o mesmo checkout).
- Correção: separar `idempotency_error` (definitivo, bug do chamador) de 409 concorrente (repetível com a mesma chave e backoff). Teste dedicado.

**M3. `locale` valida só o formato, não o enum da Stripe.**
- Evidência: `requests.ts:8,80-81`; `stripe-gateway.test.ts:109` usa `"pt"`. Valores aceitos: `pt`, `pt-BR`, `en`, `en-GB`, `fr`, `fr-CA`, etc. `pt-PT` e `en-US` não existem no enum.
- Risco: `pt-PT` (mercado Portugal, provável) dá 400 e bloqueia o checkout.
- Correção: mapa fechado de locale do site para locale da Stripe (`pt-PT` -> `pt`), ou `auto`; falha de teste se o valor não estiver na lista.

**M4. `charge.refunded` e eventos de refund compartilham `kind: "refund.updated"` com semânticas de valor diferentes.**
- Evidência: `events.ts:174-187` usa `amount_refunded` (acumulado da charge); `events.ts:189-208` usa `amount` (delta do refund individual).
- Risco: o consumidor que somar `money` conta em dobro (refund.created mais charge.refunded para o mesmo estorno) ou não distingue parcial de total. Reembolso/receita errados.
- Correção: o mapeamento deve identificar a base (`refs.refundId` presente = delta; só `chargeId` = acumulado), ou ignorar `charge.refunded` e usar só `refund.*`, ou acrescentar `money.basis`. Documentar no contrato.

**M5. Não se guarda nem se confere `api_version` do evento nem se cruza `livemode` com o modo da chave.**
- Evidência: `events.ts:38-44` descarta `api_version`; `endpoints.ts:9` só checa o prefixo `rk_` (aceita `rk_test_` e `rk_live_`).
- Risco: o destino do webhook usa a versão configurada na criação (doc), não o `Stripe-Version` das chamadas; uma versão diferente muda o formato dos objetos. Chave de teste em produção, ou segredo de teste com chave live, passa na validação.
- Correção: ler `api_version` do envelope, comparar com `STRIPE_API_VERSION` e alertar; o chamador rejeita `livemode` diferente do ambiente configurado. Registrar no checklist: destino SNAPSHOT com versão fixada.

## Baixa

- **Contrato desatualizado em relação ao código.** `ignored` (código `types.ts:98`) versus `"unknown"` (fluxos linha 162); `getSession` versus `retrieveSession`; `verifyWebhook(rawBody, headers)` versus `(rawBody, header, secrets, now)`; `expireSession` ganhou `idempotencyKey`; `locale` e `allowedMethods` mudam de tipo. Recomendação: manter `ignored` (coincide com o estado `ignored` da caixa de entrada, arquitetura linha 115, e com fatos §1.2 "unknown -> ignored"), e atualizar o §6.1. O tipo `type` bruto é preservado em `NormalizedGatewayEvent.type`, o que dá a rastreabilidade que `unknown` daria.
- **`billingCountry` ausente.** Justificável: a Checkout Session hospedada não tem parâmetro para pré-preencher o país de cobrança (só `billing_address_collection`, `customer`). Remover do contrato §6.1, ou registrar que o país vem do mercado e do `customer_details` do evento. O mercado deve ser validado no servidor pelo endereço, não pelo valor do Stripe.
- **Chave só `rk_`.** Coerente com a doc (RAK recomendada, `sk_` não recomendada para novos usos) e coberto por teste (`stripe-gateway.test.ts:188`). Efeitos: o desenvolvedor não pode usar a `sk_test_` padrão do sandbox; exige criar RAK com permissões mínimas de Checkout Sessions (escrita/leitura) e Refunds (escrita). Documentar as permissões da RAK e a política de acesso (IP/ASN) no runbook. `rk_` com `length > 8` é fraco, mas basta como sanidade.
- **Allowlist EUR/USD/GBP/BRL** (`currency.ts:4-9`): coerente com a decisão de mercados; fecha por padrão e falha com `UnsupportedCurrency` na criação. Todas são de 2 casas decimais, então a aritmética em centavos está correta; qualquer moeda zero-decimal exigiria tratamento. A aceitação de BRL por conta Stripe do país da empresa e os métodos disponíveis (Pix exige conta brasileira) são **[confirmar]** com o dono. Valores mínimos de cobrança por moeda não são validados (a Stripe devolve 400 e vira `Api4xx`).
- **Guardas ausentes**: `client_reference_id` (máx. 200), `customer_email` (máx. 800, sem formato), `line_items` (máx. 100 contando o frete), `name` do produto sem limite, `successUrl` aceita `http:` em produção (`requests.ts:24-32`). Frete como linha de item (`requests.ts:70-77`) impede a Stripe de distinguir frete de produto; ok para MVP, mas a reconciliação do frete depende do `metadata`/banco.
- **Eventos de disputa não mapeados**: `charge.dispute.funds_withdrawn` e `funds_reinstated` (existem) afetam o caixa e viram `ignored`; avaliar para a conciliação (financial-auditor).
- **`refundSchema.status` sem `nullish`** (`stripe-gateway.ts:70`): se a Stripe devolver status nulo, o reembolso já criado vira `UnexpectedResponse` com `outcomeUnknown`, o que é seguro (força consulta), mas vale confirmar a anulabilidade. **[confirmar]**
- **Rejeição de `t` duplicado** (`signature.ts:55`): mais estrito que a doc; inofensivo hoje.
- **PII em `raw`**: o evento completo guarda e-mail e endereço do cliente (`customer_details`); a tabela de eventos precisa de retenção (DI-14) e de acesso restrito.
- **Reembolso sem `reason`** (`requests.ts:89-102`): opcional; considerar `requested_by_customer` para o relatório da Stripe.

## Perguntas em aberto (decisão do dono)

1. Métodos de pagamento por mercado: lista explícita (`allowed_payment_method_types`) ou dinâmicos do Dashboard? Afeta B1.
2. Locale por mercado (M3) e idiomas aceitos.
3. BRL: a conta Stripe é capaz de cobrar em BRL e quais métodos? Pix? **[confirmar]**
4. Tratamento de falha de cartão (A2): uma recusa cancela o pedido ou só o fim da sessão cancela? Recomenda-se só o fim da sessão.
5. Quem tem as permissões da RAK e quem aprova o reembolso (aprovação em duas pessoas)?
6. Retenção do `raw` dos eventos (DI-14).

## Testes recomendados

1. `buildSessionForm` nunca emite `payment_method_types`; emite `allowed_payment_method_types[i]`; falha se método ausente na resposta.
2. Evento autêntico com moeda fora da allowlist, `payment_status` desconhecido e objeto sem campos: não lança; `kind: "ignored"` com `raw` preservado.
3. Sequência `payment_intent.payment_failed` -> `checkout.session.completed` (pago): estado final pago, sem exceção `late_payment`.
4. `refund.created` seguido de `charge.refunded` para o mesmo estorno: valor reembolsado contado uma vez; dois reembolsos parciais.
5. 409 concorrente com a mesma chave: repetível e devolve a mesma sessão; mesma chave com parâmetros diferentes: erro definitivo.
6. Repetição por timeout (`outcomeUnknown`) com a mesma chave e o mesmo `expiresAt`: uma só sessão; e `expiresAt` com menos de 30 min: recusado localmente.
7. `locale` `pt-PT`, `en-US`: mapeados ou recusados localmente.
8. Webhook: evento duplicado, fora de ordem (`async_payment_succeeded` antes de `completed`), `livemode` diferente do ambiente, `api_version` diferente.
9. Cabeçalho com `v1` correto em segundo lugar entre vários, `v0` válido com `v1` inválido (já cobertos); adicionar corpo em bytes não UTF-8 vindo de `request.text()` do runtime real (Workers).
10. Teste de contrato em sandbox da Stripe (com autorização do dono): criar sessão com a versão fixada e conferir 200; `stripe trigger` para os 13 eventos mapeados.

## Arquivos revisados

`src/lib/shared/payments/{types,gateway,errors,test-helpers}.ts`, `stripe/{signature,events,stripe-gateway,endpoints,currency,requests}.ts`, `fake/index.ts` e os testes `signature.test.ts`, `events.test.ts`, `stripe-gateway.test.ts`, `fake/fake.test.ts` (estes dois últimos lidos por busca dirigida, não integralmente).
