# Arquitetura de implementação da loja online (fluxos, contratos, runtime, loja pública, segurança e operação)

> **Estado: proposta, aguardando aprovação do dono.** Data: 26 de novembro de 2026. Parte 2 de [ecommerce-arquitetura.md](ecommerce-arquitetura.md) (visão, módulos, dados, estados, plano, ADRs, riscos e perguntas ao dono: §1 a §4 e §11 a §14). A numeração §5 a §10 segue a lista de requisitos do desenho. Fases (Fase 0 a 6) e decisões (D1 a D39) são do [roadmap](ecommerce-roadmap.md) e são citadas por identificador. Nomes de tabelas, funções e estados são os de [ecommerce-arquitetura.md §3 e §4](ecommerce-arquitetura.md). Siglas de validação (TC, L, CC) e a marca **[C]** (tarefa crítica) são as da Parte 1.
>
> **Nada aqui foi executado.** Chamadas, eventos e campos de Stripe e Gelato que não foram verificados em fonte oficial nesta análise estão marcados **[confirmar]**; as páginas a consultar estão na §6.4.

## 5. Fluxos detalhados

Convenção: **[DB]** = dentro de uma transação SQL; **[ext]** = chamada externa (fora de transação); **[idem]** = onde a idempotência atua; **[falha]** = o que acontece se o passo falhar.

### 5.1 Preço, portes, imposto e moeda no servidor (Fase 1 e Fase 3)

1. O navegador envia apenas: `marketId`/país, região, `[{variantId, quantity}]` e, no checkout, o **total que o cliente viu** (`expectedTotalCents`) para detectar mudança. Qualquer outro valor monetário recebido é ignorado.
2. [DB] `shop_quote(mercado, país, região, linhas)`: lê `markets` (estado `pilot`/`open`, loja não pausada, teto não atingido), `market_variant_prices` (`sellable`), `market_shipping_rates` (ativa, `valid_until` válido), `market_tax_rules` (vigentes na data) e `currencies`. Calcula linhas, porte, imposto (incluído ou somado conforme `tax_mode`), estimativa de duties conforme `duty_mode` e total. Devolve também `blockers[]`.
3. Mercado com `tax_mode` ou `shipping_mode` nulo (decisão D4, D3 pendente) devolve o bloqueador `market_not_configured`: a loja **não vende** em vez de adivinhar.
4. [falha] sem tarifa de porte para o destino → `shipping_unavailable`; variação sem preço no mercado → `variant_not_sellable`; as duas escondem o botão de compra e bloqueiam o servidor.
5. A mesma função serve à página de carrinho (leitura anon, só dados públicos), ao checkout (re-executada dentro de `shop_checkout_begin`) e ao portão de margem (`market_unit_economics`), por isso preço mostrado e preço cobrado não divergem (ADR-3).

### 5.2 Checkout e sessão Stripe (Fase 3)

| # | Passo | Onde | Idempotência / falha |
|---|---|---|---|
| 1 | Cliente confirma morada, e-mail e **aceite explícito** dos termos (versão por idioma) | server fn `site/shop/checkout.functions.ts` | validação zod; rate limit (`rate_limit_hit`) por IP e e-mail; desafio antibot **[confirmar]** |
| 2 | Servidor valida o cookie do carrinho (hash) e o país contra o mercado | server fn → RPC (service role, allowlist) | país fechado: recusa com motivo, **carrinho preservado** (§5.11) |
| 3 | [DB] `shop_checkout_begin(...)`: lock do carrinho, `shop_quote` interno, compara com `expectedTotalCents`; se diferir devolve `quote_changed` + novo preço (US3.2); insere `shop_checkouts` (`created`, linhas copiadas, termos, expira em N minutos) | SQL | **[idem]** `idempotency_key = hash(carrinho, revisão do carrinho)`: repetir devolve o mesmo checkout |
| 4 | [ext] `PaymentGateway.createCheckoutSession` com `lines` e `shipping` vindos do **checkout gravado** (nunca do navegador), `currency`, `allowedMethods` do mercado, `expiresAt`, `client_reference_id = checkout.id`, e-mail e locale | `shared/payments` | **[idem]** cabeçalho de idempotência do Stripe = `checkout:{id}:{tentativa}` **[confirmar nome do cabeçalho e janela de retenção]**; [falha] erro retentável (5xx, rede): servidor repete uma vez com a mesma chave; sem sucesso, checkout fica `created` e é expirado pelo job; nada foi cobrado |
| 5 | [DB] `shop_checkout_attach_session`: grava `payment_sessions` (`open`), checkout → `awaiting_payment`; confere valor e moeda da sessão = checkout | SQL | `unique (provider, external_id)`; divergência → exceção `amount_mismatch` e **não** devolve URL |
| 6 | Servidor devolve o URL da página hospedada do gateway; o navegador redireciona | server fn | cartão nunca toca o servidor nem o banco |
| 7 | Regresso a `/shop/.../obrigado?c=…`: a página consulta o **estado no banco**; mostra «a confirmar pagamento» até `paid` (US3.5) | rota | o retorno do navegador **não** muda estado |

Métodos: `allowedMethods` = `market_payment_methods` ativos ∩ `payment_method_catalog` do país/moeda. MB WAY só quando o país do cliente é PT e a moeda é EUR **[confirmar regra de elegibilidade na página oficial]**. 3DS/SCA é do gateway; o fluxo não o desliga (Fase 2).

### 5.3 Webhook Stripe: recepção (Fase 2)

Rota `POST /api/webhooks/stripe` (`server.handlers`, sem sessão).

1. Ler o **corpo bruto** (`await request.text()`), nunca `request.json()`; ler o cabeçalho de assinatura.
2. `PaymentGateway.verifyWebhook(raw, headers)`: verifica assinatura com o segredo do endpoint e tolerância de relógio. Falha → registra (sem corpo completo) em log e responde **400**; nenhum efeito.
3. Descartar evento cujo `livemode` não corresponde ao ambiente (§9.1).
4. [DB] `insert into payment_gateway_events ... on conflict (provider, event_id) do nothing returning id`. **[idem]** repetido → responde 200 sem processar de novo (se o original já está `processed`) ou reprocessa se estiver `received`/`failed`.
5. Se a gravação falhar (banco indisponível): responde **5xx** (o Stripe repete **[confirmar política de repetição]**).
6. Processa na hora: [DB] `gateway_event_process(event_id)` (§5.4). Em sucesso marca `processed`.
7. Se o processamento falhar depois de gravado: grava `failed`, `attempts+1`, `next_attempt_at` com recuo, enfileira `gateway.event.process` e responde **200** (ADR-9). Alerta quando `attempts` chega ao limite.
8. Resposta rápida: o passo 6 é um RPC curto; nenhum e-mail, nenhuma chamada à Gelato, nenhuma chamada Stripe dentro do webhook.

### 5.4 Processar evento e liquidar (Fases 2 e 3)

[DB] `gateway_event_process(p_event)` numa transação:

1. `select ... for update` no evento; se `processed`, retorna (**[idem]**).
2. Despacha por `kind` normalizado (§6.1). Eventos fora da lista viram `ignored` com motivo.
3. **Pagamento confirmado** (`payment.succeeded`):
   - localiza `payment_sessions` por `external_id` (ou `client_reference_id`) com `for update`; ausente → exceção `orphan_payment` e `processed` (não perder o dinheiro de vista);
   - valida **valor e moeda** contra a sessão; divergência → exceção `amount_mismatch`/`currency_mismatch`, **sem** liquidar;
   - sessão `succeeded` → retorna (no-op);
   - `kind = 'receivable'`: `payments_record_gateway` bloqueia o recebível `for update`, insere `receipt` com `source='gateway'`, `external_ref`, `idempotency_key = provider:event_id:1`, valida «não excede saldo»; sessão → `succeeded`;
   - `kind = 'checkout'`: `shop_checkout_settle` (abaixo).
4. **Pagamento pendente** (`payment.processing`): sessão e checkout → `processing`; **nenhum** recebimento.
5. **Falhado/expirado:** sessão → `failed`/`expired`; checkout idem; libera o link da OS (US2.3).
6. Enfileira `jobs` (e-mail de confirmação e, em 4B, `pod.submit`) **na mesma transação**: ou tudo ou nada (outbox).

**`shop_checkout_settle` (mesma transação):** (a) lock do checkout; `paid` → devolve o pedido existente; (b) cliente: achado por `email_norm` ou criado (origem `site`); (c) cria `orders` (`channel='site'`, `status='confirmed'`, `payment_terms='prepaid'`, `currency`, `delivery_address` = cópia, `due_date` = hoje + prazo máximo), `order_items` (cópia: SKU, nome, preço, `supply='external'`, `stage='production'`), `order_charges` (porte, imposto somado, duty), `shop_orders` e `shop_tracking_codes`; (d) cria o **recebível** com base = total e o recebimento do gateway; (e) checkout → `paid`, `order_id`; (f) enfileira jobs. **Não** chama `confirm_order` (V4) nem o trigger de recebível (V6). [falha] qualquer erro de negócio (variante retirada, mercado `closed`) **não** desfaz o recebimento: o evento é registrado, o checkout vai a `review`, exceção `settle_failed` e alerta; a equipe honra ou reembolsa.

### 5.5 Eventos fora de ordem e reprocessamento

- A decisão é sempre pelo **estado atual no banco**, não pela ordem de chegada. Reembolso/disputa recebidos antes do sucesso: gravados; ao processar, se não há `receipt` correspondente, exceção `refund_without_payment` e novo agendamento (recuo) até o sucesso chegar ou um limite de tentativas.
- Estados terminais não retrocedem (§4.2, §4.3 da Parte 1). Sucesso depois de `expired`: §5.9.
- **Reprocessamento** (painel, `payments.gateway`): a função usa o mesmo caminho; reprocessar um evento `processed` não altera nada. Reprocessar `failed` zera o recuo. Todo reprocessamento grava ator e hora.
- O job `gateway.reconcile` compara, por janela, os eventos do Stripe (listagem pela API) com `payment_gateway_events` para achar evento perdido **[confirmar endpoint de listagem e retenção]**.

### 5.6 Reembolso e disputa (Fase 2; evidências na Fase 5)

**Reembolso (equipe, `payments.refund`)**

1. [DB] `payment_refund_request(receivable, original_payment, valor, razão, idem)`: bloqueia o recebível; valida que `valor ≤ recebido líquido − reembolsos pendentes/bem-sucedidos` e que a moeda é a do recebimento; cria `payment_refunds` (`requested`) com `idempotency_key`.
2. [ext] `PaymentGateway.refund` com a mesma chave. [falha] erro retentável: repete; definitivo: `failed` e o saldo **não** muda; ambíguo (timeout): estado `pending` e confirmação pelo evento.
3. Evento de reembolso confirmado → [DB] `payment_refund_confirm` insere o movimento `refund` (imutável) e `payment_refunds → succeeded`. O saldo só muda aqui (A5).
4. Falha do gateway não altera `payments`. Reembolso total de pedido não produzido aciona cancelamento (T4A.8).

**Disputa**

1. Evento de disputa aberta → `payment_disputes (needs_response)`, `notification payment.dispute` e exceção visível no pedido com prazo.
2. Evento de fechamento (`won`/`lost`) → atualiza; `lost` cria movimento próprio e marca a exceção para o `financial-auditor` **[confirmar tratamento contábil]**. O Stripe pode debitar o valor mesmo antes do fechamento **[confirmar]**; o ERP mostra «em disputa» como indicador.
3. Resposta com evidências é Fase 5 (pacote automático); na Fase 2 só alerta (roadmap).

### 5.7 Envio à Gelato, 4A: acionado pela equipe com portão de pagamento

1. Equipe abre a OS ou a lista «pagos, não enviados» e clica «Enviar à Gelato» (`pod.send`).
2. [DB] `pod_send(order, version)`: bloqueia o pedido; chama `pod_send_gate`; se houver bloqueadores devolve a lista (UI mostra motivo, botão desativado). O portão checa: recebível `paid` (recebido ≥ devido, moeda igual); morada completa; toda linha `external` com vínculo `verified` e destino `verified`; `print_files.valid`; mercado não `closed` (P8 para `paused`); nenhum `pod_orders` vivo.
3. [DB] cria `pod_orders` (`pending`, `attempt_no`, `reference_id = número da OS`, ou `número-R{n}` em reenvio confirmado) com lock; o **índice parcial único** impede dois vivos. **[idem]** clique duplo: o segundo recebe o existente.
4. [ext] gera URLs assinadas dos ficheiros (validade ≥ janela de download da Gelato **[confirmar]**, D11 b) e chama `PodProvider.createOrder` com referências determinísticas. Estado `submitting` com lease.
5. Sucesso: [DB] guarda `external_id`, estado `submitted`; linhas da OS seguem `production`; log de status.
6. [falha] **resposta ambígua/timeout/5xx:** antes de qualquer nova tentativa o sistema consulta `PodProvider.findByReference(reference_id)`; se existir, adota-o (não cria outro). **Recusa definitiva (4xx):** `failed` + `blocked_reason` na OS (indicador); equipe corrige morada/ficheiro e reenvia (passo 3 com confirmação: ver abaixo). Nenhum reembolso automático (US4A.3).
7. **Reenvio:** só quando a equipe confirma, no portal da Gelato, que a tentativa anterior não existe/falhou; a UI exige essa confirmação, grava autor e razão e marca a tentativa anterior `superseded`; nova referência `-R{n}`.
8. **Tracking (4A):** equipe cola transportadora e código; [DB] cria `pod_shipments`, `order_fulfillments` + itens sem movimento de stock, avança linhas, e enfileira e-mail ao cliente (um por marco, `dedupe_key`). `order_refresh_status` chega a «Em entrega»/«Concluída» pelas regras existentes; a venda é gerada como hoje (V15).
9. **Cancelamento antes da produção:** só com confirmação humana do estado na Gelato; `pod_orders → cancel_requested → canceled`; reembolso pelo §5.6.

### 5.8 Envio automático, 4B (esboço)

Depois do `settle`, job `pod.submit` (dedupe `pod:{order}`) chama a **mesma** `pod_send` com ator `system`; o portão não muda. Falha de envio: recuo e alerta; `dead` → exceção. Mercado `paused/closed`: o job espera (não falha). Habilitação por flag `auto_send` em `shop_settings` e por mercado.

### 5.9 Expiração de sessões e pagamento tardio

- **Job `checkout.expire`** (a cada minuto): checkouts `created`/`awaiting_payment` com `expires_at` vencido → `[ext]` `expireSession` (se existir) e [DB] `expired`; sessões de OS idem. Não há reserva de stock a liberar (A7).
- **Sucesso depois de `expired`** (`late_payment`): se valor e moeda coincidem, o dinheiro **existe**: `settle` é tentado com o snapshot do checkout (preço da época); se o mercado/variante ainda permitem, honra e marca `late_payment` informativo; se não, `review` + exceção para reembolso. Nunca ignorar silenciosamente.
- **Mercado pausado entre início e pagamento:** pedido segue a regra de P8; o padrão proposto é honrar o checkout já pago.

### 5.10 Webhook Gelato, 4B (esboço, depende do contrato verificado)

`POST /api/webhooks/gelato`: autenticação conforme **[confirmar mecanismo]** (se for só um cabeçalho/segredo compartilhado, comparar em tempo constante; **rejeitar sem verificação**); gravar em `pod_events` (unique) → `pod_event_process`: mapear via `pod_status_map`; aplicar só se o posto aumenta (§4.3); mesclar tracking; criar `pod_shipments`; abrir `pod_exceptions` em estado de falha/exceção; evento desconhecido → `ignored` + alerta. Um e-mail por marco.

### 5.11 País não habilitado e lista de espera

1. **Seletor e catálogo:** só mercados `pilot`/`open` aparecem como comprável; `waitlist` e `closed` mostram aviso e, se D36 permitir, o formulário de espera.
2. **Servidor recusa:** `shop_checkout_begin` re-checa o estado do mercado (`market_not_open`) mesmo que o navegador envie outro país. A resposta mantém o carrinho (apenas aquele país fica bloqueado) e indica o motivo.
3. **Lista de espera:** `shop_waitlist_join(email, país, locale, versão do consentimento)` (RPC com rate limit); `unique (email_norm, country_code)` torna repetir inofensivo; confirmação por e-mail (dupla) **[decisão com D36]**; descadastro por link; retenção definida (P14).
4. Mercado `paused`: novos checkouts recusados com mensagem de pausa; pedidos pagos seguem.

### 5.12 Link de pagamento da OS (Fase 2)

1. [DB] `payment_session_create(receivable)` (`payments.register`/`payments.gateway`): lê o **saldo devido** no servidor (ignora valor do navegador); expira a sessão anterior (índice parcial único); cria `payment_sessions` (`created`).
2. [ext] cria a sessão no gateway com a moeda do recebível; [DB] `open` com URL e prazo.
3. Pagamento chega pelo §5.3/§5.4 (`kind='receivable'`); valor > saldo → recusado (`payment_exceeds_balance`) e exceção.
4. Falha na criação externa: sessão marcada `failed`; nada é cobrado.

## 6. Contratos das interfaces

Assinaturas **conceituais** (não executáveis). Todas as quantias são `{ amountCents: number; currency: CurrencyCode }`. Sem `any`; erros por união discriminada.

### 6.1 `PaymentGateway` (`src/lib/shared/payments/gateway.ts`)

Assinaturas reais (implementadas no L17; tipos em `src/lib/shared/payments/types.ts`). Dinheiro: `{ amountCents: number; currency: CurrencyCode }`, centavos inteiros, moeda ISO maiúscula, só EUR, USD, GBP e BRL (fora disso: erro `unsupported_currency`).

```ts
interface PaymentGateway {
  readonly provider: "stripe"
  createCheckoutSession(i: CreateSessionInput): Promise<GatewaySession>
  retrieveSession(externalId: string): Promise<GatewaySessionState>
  expireSession(externalId: string, idempotencyKey: string): Promise<void>
  refund(i: RefundInput): Promise<GatewayRefund>
  verifyWebhook(rawBody: string, signatureHeader: string | null | undefined, secrets: readonly string[], now: Date): Promise<NormalizedGatewayEvent>
}
type CreateSessionInput = {
  reference: { kind: "checkout" | "receivable"; id: string }
  idempotencyKey: string
  currency: CurrencyCode
  lines: { name: string; unitAmountCents: number; quantity: number }[]
  shipping: { name: string; amountCents: number } | null
  customerEmail: string | null
  allowedMethods: string[]
  locale: string | null
  expiresAt: Date
  successUrl: string
  cancelUrl: string
}
type RefundInput = { paymentId: string; money: Money; idempotencyKey: string; reference: GatewayReference | null }
type NormalizedGatewayEvent = {
  provider: "stripe"; eventId: string; type: string; apiVersion: string | null; livemode: boolean; occurredAt: Date
  kind: "payment.succeeded" | "payment.processing" | "payment.failed" | "payment.attempt_failed" | "session.expired"
      | "refund.updated" | "charge.refunded" | "dispute.opened" | "dispute.updated" | "dispute.closed" | "ignored"
  reason?: "unknown_type" | "unmappable" | "livemode_mismatch"
  refs: { sessionId?: string; paymentId?: string; chargeId?: string; refundId?: string; disputeId?: string; reference?: { kind: string; id: string } }
  money?: Money
  refundedTotalCents?: number; currency?: CurrencyCode
  paymentStatus?: "paid" | "unpaid" | "no_payment_required"
  objectStatus?: string
  raw: unknown
}
class PaymentError extends Error { code: PaymentErrorCode; retryable: boolean; outcomeUnknown: boolean; status: number | null }
```

- **Erros:** `PaymentError(code, { status, outcomeUnknown })` com `retryable` derivado do código. Códigos: `signature_invalid`, `signature_expired`, `signature_missing`, `secret_invalid`, `config_invalid`, `payload_invalid`, `invalid_request`, `unsupported_currency`, `api_4xx`, `api_5xx`, `network`, `timeout`, `rate_limited`, `unexpected_response`, `idempotency_conflict`. Retentáveis: `api_5xx`, `network`, `timeout`, `rate_limited`. `outcomeUnknown` é verdadeiro em escrita (POST) após timeout, rede, 5xx ou resposta inesperada, e em 409 sem `idempotency_error` (requisição concorrente, tratada como `rate_limited`); nesse caso reenviar com a **mesma** chave de idempotência e o **mesmo** `expiresAt`.
- **Idempotência:** `idempotencyKey` é obrigatório em criar sessão, expirar e reembolsar; o adaptador o envia no cabeçalho `Idempotency-Key`. Só `error.type = idempotency_error` vira `idempotency_conflict` (não retentável).
- **Sessão:** `expiresAt` entre 30 min e 24 h a partir do relógio do adaptador; URLs só https (http apenas para localhost por opção explícita), sem usuário/senha; `locale` fora da lista do Stripe é omitido; `allowedMethods` vai em `allowed_payment_method_types[i]` (a API fixada removeu `payment_method_types` na criação). O servidor deve conferir `GatewaySessionState.paymentMethodTypes` (resposta) contra os métodos esperados.
- **Webhook:** `verifyWebhook` só lança erro para assinatura/segredo/configuração ou corpo que não é JSON de evento (`payload_invalid`). Assinatura válida com conteúdo não mapeável devolve `kind: "ignored"` com `reason`, preservando `type` e `raw`. Evento de modo diferente do da chave (`rk_live_`/`rk_test_`) devolve `ignored` com `reason: "livemode_mismatch"`.
- **Payload da caixa de eventos (L19):** o corpo gravado em `payment_gateway_events.payload` é o evento **normalizado** (`kind`, `refs`, `money`, `reason`), sem o corpo bruto do provedor. `method` e `methodDetail` são **opcionais** e ainda não fazem parte de `NormalizedGatewayEvent`: a ingestão (L21) os produz a partir da cobrança/método de pagamento, senão o recibo nasce como cartão sem detalhe. `refs.paymentId` é obrigatório em `payment.succeeded`. Contrato completo no cabeçalho de `supabase/migrations/20261203000100_gateway_functions.sql`.
- **Adicionar outro gateway** (ex.: um português para MB WAY/Multibanco): implementar a interface em `shared/payments/<nome>/` e acrescentar ao enum `GatewayProvider` + CHECK SQL (`provider`); `gateway_event_process` só conhece `NormalizedGatewayEvent`. O `registry.ts` **não existe**: a escolha do provedor por mercado fica para a ingestão (L19/L20).
- **Mapeamento Stripe → `kind` (nomes de evento conferidos na lista oficial; payloads [confirmar] na versão de API fixada):** `checkout.session.completed` (pago ou `no_payment_required` → `payment.succeeded`; `unpaid` → `payment.processing`), `checkout.session.async_payment_succeeded` → `payment.succeeded`, `checkout.session.async_payment_failed` → `payment.failed`, `checkout.session.expired` → `session.expired`, `payment_intent.payment_failed` → `payment.attempt_failed` (**não terminal**: o cliente pode tentar outro cartão na mesma sessão; só registrar, nunca marcar a `payment_session` como falha), `charge.refunded` → `charge.refunded` com `refundedTotalCents` **cumulativo**, `refund.created/updated/failed` e `charge.refund.updated` → `refund.updated` com `money` **delta** do reembolso, `charge.dispute.created/updated/closed` → `dispute.opened/updated/closed`. Tipo não listado → `ignored` com `reason: "unknown_type"`, nunca erro.

### 6.2 `PodProvider` (`src/lib/shared/pod/provider.ts`)

```ts
interface PodProvider {
  readonly provider: "gelato"
  getProduct(productUid: string): Promise<PodProduct>
  quote(i: { items: { productUid: string; quantity: number }[]; shipTo: PodAddress; currency: CurrencyCode }): Promise<PodQuote[]>
  createOrder(i: CreatePodOrderInput): Promise<PodOrderRef>
  getOrder(externalId: string): Promise<PodOrderState>
  findByReference(referenceId: string): Promise<PodOrderRef | null>
  cancelOrder(externalId: string): Promise<PodCancelResult>
  verifyWebhook(rawBody: string, headers: Headers): Promise<NormalizedPodEvent>
}
type CreatePodOrderInput = {
  referenceId: string
  currency: CurrencyCode
  shipTo: PodAddress
  shipmentMethod: string
  items: { itemReferenceId: string; productUid: string; quantity: number; fileUrls: string[] }[]
}
type PodError =
  | { code: "invalid_request" | "auth" | "unsupported_destination" | "file_rejected"; retryable: false }
  | { code: "unavailable" | "timeout" | "rate_limited"; retryable: true }
```

- **Campos Gelato [confirmar]:** `productUid`, `orderReferenceId`, `itemReferenceId`, `files[]` por URL, `shipmentMethodUid`, `currency`, `fulfillmentCountry`, estados `created/passed/failed/canceled/printed/shipped/delivered` e lista completa de eventos, endpoints de cotação e de busca por referência, comportamento de referência repetida. **Nada disso é suposto verdadeiro:** o adaptador só é escrito depois de T0.2.
- **Adicionar outro provedor:** novo adaptador em `shared/pod/<nome>/`, registro, `pod_providers.code`; `pod_variant_links.provider` já escolhe por variação. `pod_status_map` por provedor.

### 6.3 `MarketPolicy` e preços

```ts
interface MarketPolicy {
  quote(i: QuoteInput): Promise<MarketQuote>
  assertOpen(marketId: string): Promise<void>
}
type QuoteInput = { marketId: string; country: string; region: string | null; lines: { variantId: string; quantity: number }[] }
type MarketQuote = {
  currency: CurrencyCode
  lines: { variantId: string; unitCents: number; quantity: number; lineCents: number; priceRowId: string; priceRevision: number }[]
  shipping: { rateId: string; cents: number; etaMinDays: number; etaMaxDays: number } | null
  tax: { mode: TaxMode; totalCents: number; rules: { ruleId: string; baseCents: number; taxCents: number }[] }
  duties: { mode: DutyMode; estimateCents: number | null }
  totalCents: number
  blockers: MarketBlocker[]
}
type MarketBlocker = "market_not_open" | "market_not_configured" | "store_paused" | "cap_reached"
  | "variant_not_sellable" | "destination_not_served" | "shipping_unavailable" | "quote_stale"
```

`SqlMarketPolicy` chama `shop_quote` e valida a saída com zod (`parseOutput`, padrão existente). **Extensão futura:** `TaxCalculator` (ex.: Stripe Tax **[confirmar cobertura e custo]**) só se `markets.tax_mode='external'`; a política chama o calculador e `shop_checkout_begin` recebe as linhas de imposto para gravar, ainda dentro da validação de totais (ADR-3).

### 6.4 Fontes oficiais a verificar (não consultadas nesta análise)

Stripe: Checkout Sessions e fulfillment, webhooks e assinatura (`Stripe-Signature`, tolerância), idempotência, reembolsos, disputas, Stripe CLI para testes, métodos de pagamento por país e MB WAY (já citada no roadmap: `docs.stripe.com/payments/mb-way`), uso em Cloudflare Workers. Gelato: `developers.gelato.com/docs/orders/order_details`, `/docs/webhooks`, `/docs/products/catalog/get/`, `/reference/quote` (citadas no roadmap). Cloudflare: limites de Workers, `waitUntil`, Cron Triggers, Queues. Supabase: `pg_cron`, `pg_net`, funções com `service_role`.

### 6.5 Pontos de extensão para o MCP (sem desenhar o MCP)

- Funções de domínio TS recebem `Caller` (`{ supabase, userId }`, `server-guards.ts`) ou um `SystemActor` (`{ kind: 'system'; source }`), nunca leem cookie dentro do miolo; a server fn só cria o `Caller`.
- Toda escrita SQL grava ator (`actor_id`, `actor_kind`) e razão; um futuro `client_id` de IA entra como coluna nas tabelas de log, sem mudar as funções.
- Ações de alto risco (reembolso, envio, cancelamento, mudar estado de mercado) já são funções com `p_version` e `p_idem`; confirmação humana é decisão do MCP (documento próprio).

## 7. Runtime Cloudflare Workers

### 7.1 Rotas de servidor

| Rota | Método | Papel | Autenticação |
|---|---|---|---|
| `/api/webhooks/stripe` | POST | corpo bruto → verificação → gravação → processamento | assinatura do Stripe |
| `/api/webhooks/gelato` (4B) | POST | idem | **[confirmar]** |
| `/api/jobs/tick` | POST | roda o runner por até N jobs/segundos | cabeçalho com segredo (`JOBS_TICK_SECRET`), comparação em tempo constante |
| checkout e carrinho | server fns (`createServerFn`) | validação, RPC, sessão | cookie do carrinho + rate limit |

Padrão da rota: `createFileRoute("/api/webhooks/stripe")({ server: { handlers: { POST: ... } } })`, igual ao `sitemap[.]xml.ts`. A rota só lê o corpo e chama `erp/payments/gateway/webhook/ingest.ts`.

### 7.2 Limites e orçamento

Limites de CPU, tempo de parede e subpedidos do plano em uso **[confirmar, H4]**. Orçamento de desenho: cada webhook faz **no máximo 3 chamadas externas** (gravar, processar, marcar) sem laços; trabalho pesado vai a `jobs`; o tick processa um lote pequeno (ex.: 10 jobs ou 20 s, valores em configuração) e sai.

### 7.3 Assíncrono: opções e recomendação

| Opção | Prós | Contras |
|---|---|---|
| **A. Tabela `jobs` + claim (`skip locked`)**, acionada por `waitUntil` e por tick | sem infraestrutura nova; enfileira na **mesma transação** do pagamento (outbox); inspeção por SQL e painel; `pg_cron` já existe (V10) | polling; precisa de um agendador que chame o tick |
| B. Cloudflare Queues | entrega e retentativa nativas; escala | depende de binding no `wrangler` (V11), plano e acesso ao deploy **[confirmar H1]**; não é atômica com o banco; pior visibilidade |
| C. Cron Triggers + varredura | simples | mesma dependência de deploy; só varredura, sem fila |
| D. Supabase Edge Functions | próximo do banco | segundo runtime e segundo conjunto de segredos |

**Recomendação: A.** Agendador: `pg_cron` chamando o tick via `pg_net` **[confirmar H2]**; plano B, um agendador externo (ou Cron Trigger, se T0.3 mostrar acesso) a fazer `POST` no tick. `waitUntil` acelera, mas o tick garante. Revisão para B se o volume (4B) exigir.

**Runner:** `jobs_claim` com lease (`locked_until`); falha → `jobs_fail` com recuo exponencial (configuração) até `max_attempts`; depois `dead` + notificação `job.dead`. Handlers por `JobKind` (`email.send`, `checkout.expire`, `payment.expire`, `payment.reconcile`, `gateway.event.process`, `pod.submit` (4B), `pod.reconcile`, `retention.purge`), todos **idempotentes** (`dedupe_key`).

### 7.4 Stripe em Workers

Prova obrigatória antes de Fase 2 (T0.1): SDK `stripe` com cliente HTTP baseado em `fetch` e verificação **assíncrona** com Web Crypto; `nodejs_compat` está ativo no build (V11). Se falhar ou pesar demais: HMAC-SHA256 manual sobre `t.payload` com tolerância e comparação em tempo constante, atrás da mesma interface (ADR-7). **[confirmar nomes exatos de API do SDK e versão da API fixada]**; fixar a versão da API do Stripe em configuração para que mudanças de payload não quebrem em silêncio.

### 7.5 Segredos e variáveis (`.env.example`, só nomes)

| Variável | Uso | Observação |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | cliente de serviço | já listada; só servidor |
| `STRIPE_SECRET_KEY` | API Stripe | teste e real separados por ambiente |
| `STRIPE_WEBHOOK_SECRET` | verificação de assinatura | por endpoint e ambiente |
| `STRIPE_API_VERSION` | versão fixada | configuração |
| `GELATO_API_KEY` | API Gelato | só servidor |
| `GELATO_WEBHOOK_SECRET` (4B) | autenticação **[confirmar]** | só se o mecanismo for segredo |
| `JOBS_TICK_SECRET` | proteger `/api/jobs/tick` | rotacionável |
| `SITE_BASE_URL` | URLs de retorno e canónico | por ambiente |
| `APP_ENV` (`test` ou `live`) | separa `livemode` e provedores | evita dado de teste misturado (Fase 6) |
| `PRINT_FILE_URL_TTL_SECONDS` | validade dos URLs assinados | **[confirmar]** janela da Gelato |

Nunca com prefixo `VITE_`; nunca em código. Esta análise leu apenas o **modelo** `.env.example`; `.env.local` não foi lido.

## 8. Loja pública

### 8.1 Rotas e dados

| Rota (proposta) | Dados | Observação |
|---|---|---|
| `/shop` | mercados habilitados + sugestão de país | seletor; **não** redireciona robôs |
| `/shop/$market` | catálogo do mercado (`shop_catalog`) | SSR, cache curto |
| `/shop/$market/p/$slug` | produto, variações, preço, prazo (`shop_product`) | SSR; dados estruturados |
| `/shop/$market/cart` | carrinho (cookie) | `noindex` |
| `/shop/$market/checkout` | `begin` | `noindex` |
| `/shop/$market/thanks` | estado do checkout | `noindex`, mostra «a confirmar pagamento» |
| `/shop/order/$token` | acompanhamento | `noindex`; código por e-mail (D9) |

O prefixo `/shop` é **constante** (`SHOP_BASE_PATH`); a forma final (rotas por idioma, D23/D20) muda a constante e o `url_prefix` do mercado, não o código. `$market` não colide com a rota catch-all `$.tsx` do CMS por ser segmento estático `shop` primeiro.

### 8.2 Cache, SSR e cookies

- Leituras públicas (catálogo, produto, mercados) por RPC **anon**, com cache em memória do isolate de poucos segundos (mesmo padrão do site publicado, V8) e `Cache-Control` público curto na rota; **preço/porte nunca é cacheado entre mercados** (chave inclui mercado). Carrinho e checkout: `private, no-store`.
- Carrinho anónimo: cookie `HttpOnly`, `Secure`, `SameSite=Lax` com token aleatório de 256 bits; o banco guarda só o SHA-256. Expira em `cart_ttl_days`. Trocar de país pede confirmação e recalcula.
- Moeda e país **não** vêm de cookie sem validação: o servidor sempre confere contra `markets`.

### 8.3 SEO internacional e seletor

- `hreflang`: um par por mercado/idioma publicado e habilitado, mais `x-default`; canónico por URL; sitemap lista só páginas publicadas **e** de mercados `pilot`/`open` (US3.9). `seo-specialist` valida (T3.11).
- Seletor de país e idioma: só mercados habilitados; troca de idioma mantém o produto se existir; país sugerido por geolocalização da borda (`CF-IPCountry` **[confirmar]**) como **sugestão**, nunca redirecionamento automático.
- Idiomas: o tipo atual é `pt|en|es` (V13); mercados que exijam outros idiomas ampliam `SUPPORTED_LANGUAGES` e o conteúdo traduzível do CMS (D20); copy em pt-BR permanece até decisão do dono (A12).

### 8.4 CMS e a regra «site lê só conteúdo publicado»

- Textos de sistema (checkout, carrinho, obrigado) e páginas de loja vêm do **conteúdo publicado** pelo CMS (`site_published_content`); sem versão publicada o site responde 503 `noindex` (G2). A loja respeita o mesmo contrato: nada de texto fixo no código além de mensagens de erro de sistema.
- Dados de **produto e preço vêm do ERP** por `shop_catalog` (não do CMS): preço nunca fica «desatualizado» no site (risco do roadmap). O CMS controla vitrine, ordem e textos.
- **Depende do CMS fechado (Fase 0, G1 a G7):** componentes de loja no registo (`shared/content/blocks.ts`), textos de sistema por idioma, versões legais (`legal_document_versions.source_ref`), 503/`noindex`. Por isso T3.13 só inicia depois do gate; T3.3 a T3.10 (dados e fluxo) podem andar antes com texto provisório de sistema.

## 9. Segurança

| Tema | Controle |
|---|---|
| **Webhooks** | Assinatura sobre corpo bruto; tolerância de relógio; gravação antes de qualquer efeito; `livemode` conferido; nenhuma ação sem verificação; endpoint separado por ambiente; segredo por endpoint |
| **Service role** | Uma só porta (`shared/supabase/service.server.ts`), **só `rpc`** com allowlist `ServiceRpc`, importável só pelos módulos nomeados (lint), funções SQL concedidas apenas a `service_role`, sem `.from()` de escrita. Usada em: webhooks, jobs, checkout/carrinho/espera da loja, acompanhamento. **Não** usada no ERP (que usa `has_action` com a sessão da equipe) nem em leituras públicas (anon) |
| **Autenticação do tick** | segredo em cabeçalho, comparação em tempo constante, resposta uniforme, rate limit |
| **Rate limit e antifraude** | `rate_limit_hit` (IP hash, e-mail, token de acompanhamento) em carrinho, checkout, lista de espera e acompanhamento; limite de tentativas de checkout por e-mail; alerta de valor anómalo (limiar configurável); Stripe Radar/regras **[confirmar]**; validação de morada por país; desafio antibot (ex.: Turnstile) **[confirmar]** |
| **Preço** | Nenhum valor monetário aceito do navegador; `expectedTotalCents` só serve para comparar |
| **PII e RGPD** | Minimizar dados; cópia imutável da morada no pedido (`delivery_address`/`ship_to`); `client_ip_hash` em vez de IP; retenção e apagamento por job `retention.purge` (preservando o fiscal); `pii_erased_at`; nenhum dado de cartão no servidor ou banco; DPA com Stripe e Gelato (jurista); consentimento versionado (`legal_document_versions`); subprocessadores no aviso de privacidade. Leis dos EUA/Canadá/UK por mercado **[confirmar com jurista]** |
| **Anti-enumeração de pedidos** | Código de acompanhamento aleatório (≥ 128 bits), guardado só como hash; resposta idêntica para código inexistente, expirado e errado; tentativas limitadas; página mostra primeiro nome e dados mínimos, sem contacto completo |
| **Ficheiros de impressão** | Original privado; `print_files` privado; URL assinado **só no envio**, com validade mínima suficiente **[confirmar janela Gelato]**; nunca URL permanente; log de quando foi gerado; download pela equipe com URL curto |
| **Autorização** | Escritas de equipe com `has_action`; ações novas sem atribuição automática; mudar estado de mercado e reembolsar exigem ações próprias; RLS nas tabelas novas, sem política de escrita |
| **Segredos** | Só servidor; rotação documentada; varredura do repositório (T0.5); chaves de teste por padrão (CLAUDE.md §10) |
| **Auditoria** | `market_state_log`, `payments` (imutável), `payment_refunds`, `pod_orders` (autor e razão de reenvio), `jobs`, caixas de eventos; `actor_kind` distingue pessoa, sistema e cliente |

## 10. Observabilidade e operação

- **Logs:** `logError` (`src/lib/shared/logger.ts`) em toda falha de webhook, job e adaptador; mensagens com `event_id`, `session_id`, `order_id`, **sem** PII nem payload completo. Sem `console`.
- **Painéis (ERP):** (1) eventos do gateway e da Gelato por estado (`received/failed/ignored/processed`), com reprocessar (`payments.gateway`); (2) exceções de pagamento (`payment_exceptions`) e de POD (`pod_exceptions`); (3) fila «pagos, não enviados» com idade; (4) jobs `queued/running/dead`; (5) mercados com estado, teto e contagem semanal.
- **Alertas** (notificações do sistema): pago e não enviado além do limite (D18), evento `failed` com tentativas esgotadas, job `dead`, exceção `settle_failed`/`amount_mismatch`/`orphan_payment`, disputa aberta com prazo, divergência de custo Gelato vs cotação (Fase 6), teto de mercado próximo, mercado sem cotação válida, `reconcile` com diferença.
- **Conciliação** (job diário e sob demanda): (a) **Stripe ↔ ERP:** cada `payment_intent`/cobrança bem-sucedida do período tem `payments.external_ref` e o valor/moeda coincide; reembolsos e disputas idem; (b) **ERP ↔ Gelato:** cada `pod_orders` vivo tem `external_id` e estado compatível; cada pedido `paid` tem `pod_orders` dentro do prazo; (c) **ERP interno:** `total do checkout = recebido = soma das linhas + cobranças`; (d) fatura Gelato recebida vs `billed_cents` (Fase 6). A diferença vira exceção com dono e prazo, nunca correção silenciosa. Cobertura de API de listagem do Stripe/Gelato **[confirmar]**.
- **Runbooks curtos (a escrever na implementação):** webhook falhando; checkout pago sem pedido (`review`); pedido pago não enviado; pedido duplicado suspeito na Gelato; disputa; pausar mercado; rotacionar segredo.
- **Retenção:** payload bruto de eventos com prazo definido (P14); `rate_limit_hits` e `jobs done` com expurgo periódico.

## Documentos relacionados

| Documento | Para que serve |
|---|---|
| [ecommerce-roadmap.md](ecommerce-roadmap.md) | Escopo, fases 0 a 7, mercados habilitados e ondas, MoSCoW, decisões D1 a D39 (fonte de prioridade) |
| [ecommerce-arquitetura.md](ecommerce-arquitetura.md) | Parte 1 deste desenho: resumo e diagrama, evidência, módulos e imports, modelo de dados, máquinas de estados, plano por fase, ADRs, riscos e perguntas ao dono |
| [ecommerce-gelato-pagamentos.md](ecommerce-gelato-pagamentos.md) | Proposta técnica inicial (fluxos, API Gelato, escolha do gateway, modelo §7); superada em parte (ver §14 da Parte 1) |
| [ecommerce-mcp-ia.md](ecommerce-mcp-ia.md) | Servidor MCP para operar a loja com IA; usa os pontos de extensão da §6.5 |
