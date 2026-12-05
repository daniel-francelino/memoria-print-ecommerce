# L17 - Revisão de segurança (gateway de pagamento Stripe)

Escopo: `src/lib/shared/payments/**` (`errors.ts`, `gateway.ts`, `types.ts`, `test-helpers.ts`, `fake/index.ts`, `stripe/{signature,stripe-gateway,requests,events,endpoints,currency}.ts` e testes). Somente leitura.

## Validação executada
- Leitura completa dos arquivos do escopo e busca por prefixos de chave (`rk_`, `sk_`, `pk_`, `whsec_`), por `console`/`logError` e por consumidores fora do módulo.
- Ainda não há consumidores: nenhuma rota de webhook nem checkout chama `createStripeGateway`, `createFakePaymentGateway` ou `verifyWebhook` fora de `payments/`. Por isso, a origem do corpo bruto e das URLs de retorno não pôde ser verificada.
- Build, typecheck e testes não foram executados (conforme pedido).

## Veredito
Aprovado com ressalvas. Não há achado crítico nem alto. A verificação de assinatura está correta e falha fechada. Os achados médios são de defesa em profundidade e precisam ser fechados no lote que ligar as rotas (checkout e webhook).

## Pontos verificados (OK)
- Comparação em tempo constante: `signature.ts:98-105` usa XOR acumulado. `signature.ts:115-120` avalia todos os candidatos de todos os segredos sem curto-circuito (`constantTimeEqual(...) || matched`).
- Sem oráculo de expiração: o timestamp só é checado depois do HMAC bater (`signature.ts:121-125`). O teste `signature.test.ts:75-79` cobre isso.
- Vários `v1` e rotação: aceita o `v1` válido em qualquer posição e até 2 segredos (`signature.ts:5,63-70`). `v0` é ignorado (`signature.ts:49`). `t` duplicado, ausente ou não inteiro é rejeitado (`signature.ts:54-58`).
- Tolerância: precisa ser um inteiro positivo, senão `ConfigInvalid` (`signature.ts:72-79`). A janela é simétrica (passado e futuro, `signature.ts:123`) e o padrão é 300 s (`types.ts:123`).
- Corpo bruto: o HMAC é calculado sobre a string recebida, sem re-serializar (`signature.ts:94`). O JSON só é interpretado depois da verificação (`stripe-gateway.ts:248-255`). Corpo vazio é rejeitado (`signature.ts:112`).
- Falha fechada: header ausente, segredo inválido, tolerância inválida e payload ou moeda inválidos geram erro (`events.ts:90-103,255-263`).
- Sem vazamento de segredo ou corpo: `PaymentError` só leva `code` e `status` (`errors.ts:41-49`). O corpo de erro da Stripe só fornece `error.type` (`stripe-gateway.ts:74,102-109`). A exceção de rede é descartada (`stripe-gateway.ts:133-137`). Não há `console` nem `logError` no módulo. Os testes `stripe-gateway.test.ts:187-198,246-255,272-297` cobrem isso.
- Chave restrita: só aceita `rk_` (`endpoints.ts:9`, `stripe-gateway.ts:92-94`). A mensagem de erro não ecoa a chave. A única chave em teste é o fictício `rk_test_SUPERSECRETKEYVALUE123` (`stripe-gateway.test.ts:8`). Não há chave real no código.
- Sem dados de cartão: só Checkout hospedado (`requests.ts:60`). Nenhum campo de PAN, CVC ou `payment_method_data` é enviado ou mapeado.
- URL base fixa: `endpoints.ts:1`, com os caminhos vindos de constantes. O id é escapado com `encodeURIComponent` (`stripe-gateway.ts:193,208`). O `replace` em `:208` é seguro porque `$` sai como `%24`.
- form-urlencoded: as chaves são montadas internamente com índice numérico e os valores passam por `URLSearchParams` (`requests.ts:43-47,59-85`). `payment_method_types` e `locale` têm regex (`requests.ts:7-8,80-85`). A chave de idempotência aceita só ASCII imprimível de até 255 caracteres (`requests.ts:19-22`).

## Achados

### Médio
- M1 `requests.ts:24-32,55-56`: `assertHttpUrl` aceita `http:`, qualquer host e credenciais na URL (`https://user:pass@evil`). Se uma rota futura montar `successUrl`/`cancelUrl` a partir de entrada do cliente (ex.: `?returnTo=`), o Checkout vira um redirecionamento aberto com o domínio da Stripe. Hoje não há consumidor, então isso é hipótese. Recomendação: exigir `https:` (permitir `http:` só para `localhost` em dev), validar a origem contra uma allowlist da configuração do servidor e rejeitar `username`/`password`.
- M2 `types.ts:120`, `events.ts:272`: `NormalizedGatewayEvent.raw` leva o evento inteiro (em `checkout.session.completed` vem `customer_details`, com nome, e-mail, telefone e endereço). Não é dado de cartão, mas é dado pessoal (LGPD/RGPD). Se o consumidor gravar ou logar `raw` sem critério, a minimização fica violada. Recomendação: o consumidor grava só os campos necessários (ou o `raw` em tabela com retenção definida e RLS restrita) e nunca passa `raw` para `logError`. É decisão de retenção do dono do produto.

### Baixo
- B1 `stripe-gateway.ts:192-193,207-208`: o id só é validado como não vazio. `externalId = ".."` gera `/v1/checkout/sessions/..`, e o `fetch` normaliza para `/v1/checkout`. O host continua fixo (não há SSRF) e a resposta falha no zod, mas é path traversal dentro da API. Recomendação: validar com `^cs_(test|live)_[A-Za-z0-9]+$` (e `^pi_...` em `refund.paymentId`, `requests.ts:93`).
- B2 `stripe-gateway.ts:123-140,148-149`: o `clearTimeout` roda assim que chegam os headers. A leitura do corpo (`response.json()`, inclusive em `readErrorType`) fica sem prazo. Isso só afeta disponibilidade (um worker preso). Recomendação: limpar o timer depois de ler o corpo.
- B3 `stripe-gateway.ts:127-132`: falta `redirect: "error"`. A Stripe não redireciona, e o fetch moderno remove `Authorization` em redirecionamento cross-origin, mas fixar isso é defesa em profundidade.
- B4 `signature.ts:58-60,116`: o HMAC usa `${Number(t)}` em vez da string recebida. Com `t=0001780000000`, o payload assinado é diferente do que a Stripe assinaria. Isso não é explorável (exige o segredo), mas diverge da especificação. Recomendação: assinar `rawTimestamp`.
- B5 `signature.ts:67`: o segredo só precisa ter mais de 6 caracteres (`whsec_x` passa). Recomendação: exigir um comprimento mínimo realista (ex.: >= 32) para pegar erro de configuração.
- B6 `stripe-gateway.ts:92`: o gateway aceita `rk_live_` sem verificar o ambiente, e não há checagem de `livemode` (`events.ts:264`, `stripe-gateway.ts:202`) contra o modo esperado. Os segredos de webhook são por modo, o que já mitiga. Recomendação: o consumidor rejeita evento ou sessão com `livemode` diferente da configuração (CLAUDE.md §10: test mode por padrão).
- B7 `fake/index.ts:29`: `FAKE_WEBHOOK_SECRET` é público e o fake aceita webhooks assinados com ele. Se o fake for ligado em produção por engano (ex.: fallback quando falta a chave), qualquer pessoa forja um pagamento. Recomendação: uma regra do ESLint (como a do service role) que bloqueie importar `payments/fake` e `payments/test-helpers` fora de testes, e a fábrica de produção nunca cair no fake.
- B8 `test-helpers.ts:1`: importa `node:crypto` num arquivo que não é `.test.ts`, dentro de `src`. Se for importado por código de runtime, quebra ou incha o bundle do Worker. Fica coberto pela mesma regra de B7.
- B9 `requests.ts:40,54,65-68,79`: não há limite de tamanho para `line.name`, `reference.id` (metadata da Stripe: 500 caracteres; `client_reference_id`: 200) nem `customerEmail`, e `reference.kind` não é validado em runtime. Não há injeção (URLSearchParams codifica), mas o resultado vira um 400 da Stripe depois de gastar a chave de idempotência. Recomendação: validar antes, com zod.

### Informativo (para o consumidor do webhook)
- I1 `events.ts:159-160`: `no_payment_required` mapeia para `payment.succeeded`. O consumidor tem de confirmar `money` contra o total do pedido no servidor antes de marcar como pago ou enviar à Gelato (CLAUDE.md §4).
- I2 A tolerância de 300 s não impede replay dentro da janela. A idempotência por `eventId` gravado antes de processar (CLAUDE.md §4) é obrigatória no consumidor.
- I3 O corpo bruto precisa vir de `request.text()` antes de qualquer parser JSON do framework. Não deu para verificar, porque a rota ainda não existe.
- I4 Uma moeda fora de `STRIPE_SUPPORTED_CURRENCIES` em evento real vira `PayloadInvalid` (`events.ts:99-101`). Se a rota responder não-2xx, a Stripe reenvia indefinidamente. O consumidor deve registrar e responder 2xx em erro de payload pós-assinatura.

## Riscos restantes
- A segurança efetiva depende das rotas ainda não escritas: corpo bruto, idempotência, allowlist de URLs, tratamento de `raw` e `livemode`.
- Esta revisão não executou testes. As afirmações sobre cobertura vêm da leitura dos testes.
