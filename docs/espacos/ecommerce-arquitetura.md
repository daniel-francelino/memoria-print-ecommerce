# Arquitetura de implementação da loja online (visão, módulos, dados, estados, ADRs e plano)

> **Estado: proposta, aguardando aprovação do dono.** Nenhuma decisão aqui está aprovada. Data: 26 de novembro de 2026. Autoria: Software Architect (define **como** estruturar; escopo, fases e decisões D1 a D39 vêm do [roadmap](ecommerce-roadmap.md) e não são reabertos aqui). Parte 2 (fluxos, contratos, runtime, loja pública, segurança, operação): [ecommerce-arquitetura-fluxos.md](ecommerce-arquitetura-fluxos.md).
>
> **Regra deste documento:** onde o dono ainda não decidiu, o desenho torna a decisão **configuração (dados), não código**, e a pendência é listada em §13. Siglas de validação: **TC** = `npm run typecheck`; **L** = `npm run lint`; **CC** = `npm run check:consistency`; **FC** = `npm run format:check`; **DT** = `npm run db:types` (só depois de migração aplicada). **[C]** = tarefa crítica (CLAUDE.md §4): exige `code-reviewer` e os especialistas indicados.

## 1. Resumo executivo e arquitetura

### 1.1 Em cinco linhas

1. **Mercado é dado**: a tabela `markets` (país, estado, moeda, imposto, margem, teto, métodos) comanda preço, porte, checkout e envio. Abrir país é `market_set_state` com critérios E1 a E11 verificados, sem deploy.
2. **Pagar primeiro, produzir depois** é garantido no banco: o pedido da loja só nasce (`orders`, canal `site`) quando o **webhook verificado** confirma o pagamento; antes disso existe só `shop_checkouts` (intenção imutável). A Gelato só recebe pedido que passa em `pod_send_gate`.
3. **Duas interfaces** isolam os fornecedores: `PaymentGateway` (Stripe) e `PodProvider` (Gelato), em `src/lib/shared`. Trocar ou somar fornecedor é um adaptador novo e uma linha de registo.
4. **Preço, porte e imposto têm uma só implementação, em SQL** (`shop_quote`), reutilizada pelo checkout e pela margem mínima. O TypeScript orquestra; o navegador nunca envia valor monetário.
5. **Trabalho assíncrono por tabela `jobs` no Postgres** (claim com `skip locked`, enfileirada na mesma transação do pagamento), acionada por `waitUntil` e por um tick periódico (`pg_cron`, que o projeto já usa). Cloudflare Queues fica como alternativa [confirmar].

### 1.2 Diagrama

```
                       ┌────────────────────── Supabase Postgres ──────────────────────┐
 Visitante            │ markets · market_* · shop_carts · shop_checkouts · shop_orders │
   │                  │ payment_sessions · payment_gateway_events · payment_refunds    │
   ▼                  │ pod_* · jobs · orders/receivables/payments (existentes)        │
 ┌──────────────┐     │ funções SQL: shop_quote · shop_checkout_begin/settle ·         │
 │ site (SSR)   │ ──► │ gateway_event_process · pod_send_gate · market_set_state       │
 │ lib/site/shop│     └──────▲───────────────▲──────────────────▲──────────────────────┘
 └──────┬───────┘            │ service role  │ has_action        │ service role
        │ server fns         │ (allowlist)   │ (sessão da equipe)│ (jobs, webhooks)
        ▼                    │               │                   │
 ┌──────────────┐   ┌────────┴───────┐  ┌────┴─────────┐   ┌─────┴───────────────┐
 │ shared/      │   │ routes/api/    │  │ ERP /admin   │   │ routes/api/jobs/tick│
 │ payments     │◄──┤ webhooks/stripe│  │ markets, pod,│   │ (segredo + pg_cron) │
 │ (Stripe)     │   │ webhooks/gelato│  │ payments     │   └─────────────────────┘
 │ pod (Gelato) │   │ (4B)           │  │ lib/erp/*    │
 └──────┬───────┘   └────────────────┘  └──────────────┘
        ▼
   Stripe API · Gelato API        Fluxo: carrinho → shop_checkout_begin → sessão Stripe →
                                  webhook → gateway_event_process → shop_checkout_settle
                                  (pedido + recebimento + job) → [4A: equipe envia | 4B: job]
                                  → pod_orders → envio/entrega → acompanhamento
```

### 1.3 Evidência do código (lida nesta análise) e hipóteses

| # | Fato verificado | Fonte | Consequência |
|---|---|---|---|
| V1 | `orders.channel` já admite `site`; `blocked_reason` e `blocked_at` existem (bloqueio é indicador) | `supabase/migrations/20261005000800_orders.sql:25,36` | Não criar status novo de pedido; reutilizar |
| V2 | `payments` e `receivables` **não têm moeda**; `payments.method` é CHECK (`cash, mbway, transfer, card, other`); `idempotency_key` único; movimentos imutáveis por trigger | `20261005000900_payments.sql:59,70` e trigger `payments_immutable` | Multi-moeda exige coluna nova e auditoria dos agregados (§3.3, T2.1) |
| V3 | `payment_terms` só `on_delivery`/`deferred`; `supply` só `stock`/`made_to_order` em `order_items` e `product_variants` | `orders.sql:32,61`; `catalog.sql:262` | Novo valor de fornecimento (produção externa) e de termo (pré-pago) via migração nova |
| V4 | `confirm_order` exige `has_action`, responsável, prazo, termos, reserva de stock | `orders.sql:345` em diante | Pedido da loja não pode usá-la; precisa de função interna própria |
| V5 | `order_fulfillment_items.movement_id` é opcional | `orders.sql:132` | Envio sem movimento de stock é possível (POD) |
| V6 | O trigger `orders_a_receivable_trg` cria o recebimento a partir de `order_totals` (só soma de linhas) na transição `draft → outro` | `payments.sql` (função `orders_receivable`) | Portes e imposto não entram; ver ADR-4 e T3.1 |
| V7 | **Nenhum uso de service role em `src`** (busca por `service_role`, `SERVICE_ROLE`, `supabaseAdmin`: 0 ocorrências). `.env.example` lista `SUPABASE_SERVICE_ROLE_KEY` como segredo de servidor | busca em `src`; `.env.example` (modelo, não li `.env.local`) | Webhook sem sessão: `has_action` usa `auth.uid()` e falha para anon (`auth_profiles.sql:162`). Cliente de serviço novo e mínimo (ADR-6) |
| V8 | Padrão público existente: funções SQL chamadas como anon que validam um código secreto (portal `/o/$token`); leitura do site publicado por anon com cache de 10 s em memória | `20261012000200_order_portal.sql`; `src/lib/site/public/public.functions.ts:36-42` | Leituras públicas da loja seguem o mesmo padrão |
| V9 | Rotas de servidor usam `server.handlers`; `Caller` = `{ supabase, userId }` vindo de `requireActionServer` | `src/routes/(site)/sitemap[.]xml.ts`; `src/lib/shared/auth/server-guards.ts:4,18` | Webhooks e tick são rotas `server.handlers`; domínio recebe `Caller` ou ator de sistema (ponto de extensão do MCP) |
| V10 | `pg_cron` já é usado com tolerância a ausência | `20261005000200_notifications.sql:351-359` | Tick periódico segue o precedente |
| V11 | Build Nitro `cloudflare-module` com `nodejs_compat`, **sem bindings**; não há `wrangler.toml` no repositório (artefato gerado em `.output/`) | `.output/nitro.json`, `.output/server/wrangler.json` | Cron Triggers e Queues dependem de acesso à configuração de deploy: **[confirmar]** |
| V12 | `package.json` não tem `stripe` nem runner de testes | `package.json` | Instalar exige autorização; Vitest é decisão a confirmar |
| V13 | Idiomas do site: `pt`, `en`, `es` (conteúdo CMS e seletor) | `src/lib/shared/language.ts:5` | Insuficiente para mercados (pt-PT, fr, de); D20/D30 |
| V14 | `customers.country` é texto livre; `email_norm` indexado, **não único** | `20261005000600_customers.sql:39,51` | Cliente da loja é encontrado por e-mail normalizado, sem depender de unicidade |
| V15 | Concluir a OS gera venda automaticamente (`orders_generate_sale`) | `20261005001000_sales.sql:446` | Relatórios e venda precisam conhecer moeda e portes (T2.1, T3.1) |
| V16 | `payments_record`/`refund_payment` bloqueiam o recebível com `for update` e usam chave de idempotência por linha (`chave:n`) | `payments.sql:211,292` | Reutilizar o padrão nas funções de gateway |
| V17 | `order_refresh_status` deriva o status do pedido a partir das linhas; pode ter sido redefinida em migração posterior (`20261016000100_advance_line_while_delivering.sql`) | `orders.sql:420`; migração 20261016 | Antes de alterar, o developer lê a **última** definição |
| V18 | `Action.Payments.Refund` (`payments.refund`) já existe em TS e SQL | `actions.ts:78`; `payments.sql:17` | Não recriar; só atribuir regra de uso |

**Hipóteses (não verificadas):** H1, o pipeline de deploy permite Cron Triggers/Queues; H2, `pg_net` está disponível no projeto Supabase; H3, o SDK `stripe` corre em Workers com `nodejs_compat`; H4, limites de CPU, tempo e subpedidos do plano Cloudflare em uso. Todas marcadas **[confirmar]** em §13 e resolvidas pela Fase 0 (T0.1, T0.3).

## 2. Estrutura de módulos e pastas

Segue [project-structure.md](../padroes/project-structure.md). Regra de partida: **o domínio mora em SQL**; o TypeScript são adaptadores, orquestração e interface. Nada de `index.ts` que reexporta; imports pelo alias `@/`.

### 2.1 Mapa

| Caminho | Espaço | Conteúdo |
|---|---|---|
| `src/lib/shared/markets/` | shared | `types.ts` (`MarketState`, `TaxMode`, `DutyMode`, `ShippingMode`, `CriterionCode`), `currency.ts` (códigos e expoente), `quote.ts` (tipos e zod da saída de `shop_quote`), `market-policy.ts` (interface `MarketPolicy` e `SqlMarketPolicy`), `errors.ts` |
| `src/lib/shared/payments/` | shared | `gateway.ts` (interface `PaymentGateway`), `types.ts`, `errors.ts`, `registry.ts`, `stripe/` (adaptador), `fake/` (para testes) |
| `src/lib/shared/pod/` | shared | `provider.ts` (interface `PodProvider`), `types.ts`, `errors.ts`, `registry.ts`, `gelato/` (adaptador), `fake/` |
| `src/lib/shared/jobs/` | shared | `types.ts` (`JobKind`), `runner.ts` (claim, execução, recuo), registo de handlers injetado pelas rotas |
| `src/lib/shared/supabase/service.server.ts` | shared | cliente de service role com **allowlist de RPC** (`ServiceRpc`), sem `.from()` |
| `src/lib/erp/markets/` | erp | `markets.functions.ts`, `schemas.ts`, `types.ts` (gestão: listar, editar, critérios, mudar estado, preços por mercado, portes, impostos, métodos) |
| `src/lib/erp/payments/gateway/` | erp | `links.functions.ts` (link de pagamento da OS), `refunds.functions.ts`, `events.functions.ts` (painel), `webhook/ingest.ts`, `webhook/process.ts` |
| `src/lib/erp/pod/` | erp | `links.functions.ts`, `quotes.functions.ts`, `files.functions.ts`, `send.functions.ts`, `exceptions.functions.ts`, `webhook/` (4B) |
| `src/lib/site/shop/` | site | `catalog.functions.ts`, `cart.functions.ts`, `checkout.functions.ts`, `tracking.functions.ts`, `waitlist.functions.ts`, `cart-cookie.ts` |
| `src/components/erp/{markets,pod}/`, `src/components/erp/payments/` | erp | telas de gestão (reutilizam `components/shared/{ui,admin}`) |
| `src/components/site/shop/` | site | seletor de país, catálogo, produto, carrinho, checkout, obrigado, acompanhamento |
| `src/routes/api/webhooks/stripe.ts`, `.../gelato.ts` (4B), `src/routes/api/jobs/tick.ts` | rotas | `createFileRoute` com `server.handlers` (POST); só montam: lêem corpo bruto e chamam o módulo |
| `src/routes/(site)/shop/...` | rotas | loja pública (ver Parte 2 §8) |
| `src/routes/admin/_app/(erp)/{markets,pod}/...` | rotas | gestão |

### 2.2 Regras de importação

- **Por que `shared`**: `PaymentGateway`, `PodProvider`, tipos de mercado e o cliente de serviço são usados por `site` (checkout, cotação de portes) e por `erp` (reembolso, envio, margem). Pela regra «se dois espaços precisam, sobe para `shared`», não há exceção entre espaços.
- `site/shop` **não importa** de `erp`. Fala com o domínio por funções SQL (via `shared/supabase/service.server.ts` ou anon) e com os fornecedores pelas interfaces de `shared`.
- `erp/payments/gateway` e `erp/pod` implementam os casos de uso de equipe e de webhook; as rotas `api/*` (que podem importar de tudo) ligam o webhook ao módulo.
- **Service role** só pode ser importado por: `lib/site/shop/**`, `lib/erp/payments/gateway/**`, `lib/erp/pod/**`, `lib/shared/jobs/**` e `routes/api/**`. Imposto por `no-restricted-imports` no `eslint.config.js` (tarefa T2.3). Fora disso, é erro de lint.
- O CMS (`cms`) não importa nada da loja. Componentes de loja no CMS entram só depois do gate G1 a G7 e pelo registo de componentes de `shared/content` (Fase 3, T3.13).
- Constantes, não texto solto: `JobKind`, `MarketState`, `PaymentSessionState`, `PodOrderState` etc. como `as const` + tipo + `z.nativeEnum`/`valueOf`; chaves de cache em `QueryKey`; códigos de erro SQL em `src/lib/shared/auth/errors.ts` (o `check:consistency` exige correspondência).

### 2.3 O que vai para `shared` (resumo)

`markets`, `payments` (interface e adaptador), `pod` (interface e adaptador), `jobs`, `supabase/service.server.ts`, novas chaves em `actions.ts`, `errors.ts`, `query-keys.ts`, `enums.ts` (só enums usados por mais de um espaço, por exemplo `Currency`).

## 3. Modelo de dados

Esboço **não executável**. Convenções do projeto: nomes em inglês; dinheiro em **centavos inteiros** (`bigint` nas tabelas novas) **com moeda explícita**; escritas só por função SQL `security definer` com `has_action(...)` (equipe) ou `grant execute ... to service_role` (sistema); leitura por RLS; bloqueio otimista por `version`; `idempotency_key` único onde há comando repetível; **migrações novas, nunca editar existentes** (`AAAAMMDDNNNNNN_nome.sql`); toda tabela nova com RLS ligada.

### 3.1 Convenções transversais

| Tema | Regra |
|---|---|
| Moeda | `currency char(3)` com FK para `currencies(code)` (config: `code`, `exponent` fixo 2 por agora, `rounding` `half_up`, `active`). Quantia sem moeda é erro de desenho |
| Ator | Funções de sistema recebem `p_actor_kind` (`user`, `system`, `customer`, `provider`) e gravam `actor_id` nulo quando não há pessoa. Funções de equipe usam `auth.uid()` |
| Funções de sistema | `revoke all ... from public, anon, authenticated; grant execute ... to service_role`. Funções de equipe: `revoke ... from public, anon` e `has_action` dentro (padrão do projeto) |
| Caixa de entrada de eventos | Mesmo formato para Stripe e Gelato: `provider`, `event_id`, `unique (provider, event_id)`, `type`, `payload jsonb`, `livemode`, `received_at`, `state` (`received`, `processing`, `processed`, `failed`, `ignored`), `attempts`, `next_attempt_at`, `last_error`, `processed_at` |
| Idempotência | Tabela abaixo (§3.6) |
| Tempo | `now()` do banco; nunca relógio do navegador |
| PII | Moradas e e-mails em `shop_checkouts`/`shop_orders` como cópia imutável; `pii_erased_at` para apagamento a pedido preservando o fiscal |

### 3.2 Mercados (Fase 1)

| Tabela | Colunas principais e constraints |
|---|---|
| `currencies` | `code char(3) pk`, `exponent smallint check (exponent = 2)`, `rounding text`, `active bool` |
| `markets` | `id uuid pk`, `country_code char(2) unique check (~ '^[A-Z]{2}$')`, `name`, `state` (`closed`, `waitlist`, `pilot`, `open`, `paused`; default `closed`), `currency` (FK), `default_locale`, `locales text[]`, `url_prefix text unique`, `offers text[]` (default `{authorial}`), `tax_mode` (`inclusive`, `exclusive`, `not_collected`; **nulo até D4**), `duty_mode` (`ddp`, `dap`, `not_applicable`; nulo até D31), `shipping_mode` (`quoted`, `flat_zone`; nulo até D3), `min_margin_kind` + `min_margin_value int` e `weekly_order_cap int null` (**obsoletos desde 2026-12-06**, ver `market-restructure.md`: margem em `shop_margin_floors`, teto em `shop_settings`; `url_prefix` também obsoleto), `version int`, `created_at`, `updated_at`. Campos nulos = «decisão pendente»: `market_set_state` recusa abrir com campo nulo obrigatório |
| `market_criteria` | `pk (market_id, code)`, `code` (`E1` a `E11`), `status` (`pending`, `met`, `not_applicable`), `evidence text`, `verified_by uuid`, `verified_at`. `check (status <> 'met' or (evidence is not null and verified_by is not null))` |
| `market_state_log` | `id identity`, `market_id`, `from_state`, `to_state`, `reason text not null (<= 300)`, `actor_id`, `actor_kind`, `criteria_snapshot jsonb`, `created_at`. Só inserção (trigger de imutabilidade, como `payments`) |
| `market_variant_prices` | `id`, `market_id`, `variant_id` (FK `product_variants`), `price_cents bigint > 0`, `status` (`draft`, `sellable`, `paused`), `price_revision int` (sobe a cada mudança de preço), `version`, `updated_by`; `unique (market_id, variant_id)`. **Preço por mercado** (US1.3) |
| `market_shipping_rates` | `id`, `market_id`, `source` (`quoted`, `flat`), `label`, `price_cents`, `cost_cents null`, `pod_shipment_method text null`, `eta_min_days`, `eta_max_days`, `quote_id` (FK `pod_cost_quotes` null), `valid_until null`, `status`, `version` |
| `market_tax_rules` | `id`, `market_id`, `region text null` (estado ou província), `kind` (`vat`, `sales_tax`, `gst`, `hst`, `pst`, `other`), `rate_bps int check 0..10000`, `applies_to_offers text[]`, `valid_from date`, `valid_to date null`, `note`. Sem sobreposição por (mercado, região, tipo) (constraint de exclusão; exige `btree_gist` **[confirmar]**). **Taxas são dados; os valores dependem do contabilista (D4, D32), não são inventados aqui** |
| `payment_method_catalog` | `code pk` (`card`, `apple_pay`, `google_pay`, `link`, `mbway`, `multibanco`, `sepa_debit`, `ideal`, `bancontact`, `ach`, `interac`, …), `allowed_countries text[] null` (MB WAY: `{PT}`), `allowed_currencies text[] null`. Disponibilidade real por conta **[confirmar]** |
| `market_payment_methods` | `pk (market_id, method)`, `enabled`, `fee_bps int`, `fee_fixed_cents int` (taxas oficiais **[confirmar]**, usadas na margem), `position`. Trigger recusa método fora de `allowed_countries` |
| `market_waitlist` (Fase 3) | `id`, `country_code`, `email_norm`, `locale`, `consent_version_id` (FK `legal_document_versions`), `consent_at`, `source`, `confirmed_at null`, `unsubscribed_at null`; `unique (email_norm, country_code)` |

**Mercado versus país de destino.** Mercado = país de destino habilitado. Região (estado, província) entra como atributo da morada e seleciona `market_tax_rules.region`, sem criar um mercado por estado (EUA e Canadá, Ondas 4 e 5). Se a decisão fiscal exigir bloquear **estados**, acrescenta-se `market_regions` (bloqueio por região) sem mudar o resto [confirmar na Onda 4].

**Funções (equipe, `has_action`, `version`)**

| Função | Ação | Regra |
|---|---|---|
| `market_upsert(p_id, p_patch, p_version)` | `markets.configure` | edita parâmetros; conflito de versão → `version_conflict` |
| `market_set_criterion(p_market, p_code, p_status, p_evidence)` | `markets.configure` | registra evidência, autor e data |
| `market_set_state(p_market, p_to, p_reason, p_version)` | `markets.switch` (pausar também por `shop.manage`) | ver tabela de transições (§4.5); grava `market_state_log` com snapshot dos critérios |
| `market_price_set(p_market, p_variant, p_price, p_version)` / `market_price_activate(...)` | `prices.update` + `markets.configure` | **portão de margem** (ADR-3): `unit_economics` abaixo |
| `shop_quote(p_market, p_country, p_region, p_lines jsonb)` | anon e `authenticated` (só dados públicos) | **calculadora única** (§3.5) |

**Portão de margem (`market_unit_economics`, SQL, integer):** `receita líquida = preço − imposto incluído + porte cobrado (líquido)`; `custo = custo do produto (última cotação do destino) + custo de porte + duties se DDP + taxa do método mais cara habilitado`; ativar exige `receita líquida − custo ≥ margem mínima` (D18). Falha devolve `margin_below_minimum` com o valor em falta e o mercado (US1.3). Sem cotação para o destino: `cost_unknown` («Por apurar», nunca zero). Cotação mais velha que `quote_max_age_days` (configuração) conta como desatualizada.

### 3.3 Dinheiro existente e moeda (Fase 2)

| Mudança (migração nova) | Motivo |
|---|---|
| `receivables.currency char(3) not null default 'EUR'` (FK `currencies`); `payments.currency` idem, com trigger que exige igualdade com a moeda do recebível | V2 |
| `payments`: `source text not null default 'manual' check in ('manual','gateway')`, `provider text null`, `external_ref text null`, `method_detail text null` (FK `payment_method_catalog`), `gateway_event_id uuid null`; `unique (provider, external_ref) where external_ref is not null`; `check (source = 'manual' or external_ref is not null)` | idempotência e conciliação (V16); `method` continua `card`/`mbway`/`other` para os agrupamentos já existentes, `method_detail` guarda `ideal`, `sepa_debit` etc. sem tocar no CHECK |
| `orders.currency char(3) not null default 'EUR'`; `orders.payment_terms` aceita `prepaid` (CHECK recriado) | V3 |
| Trava de moeda: `shop_flags.multi_currency_ready bool default false`. `market_set_state` recusa abrir mercado com `currency <> base` enquanto a flag for falsa | Relatórios, painel, custos e vendas somam centavos **sem moeda** (V2, V15). Só liga depois da auditoria dos agregados (T2.1, `financial-auditor`) |

### 3.4 Gateway de pagamento (Fase 2)

| Tabela | Colunas principais |
|---|---|
| `payment_sessions` | `id`, `provider`, `external_id`, `kind` (`receivable`, `checkout`), `receivable_id null`, `checkout_id null` (exatamente um, CHECK), `amount_cents bigint`, `currency`, `allowed_methods text[]`, `state` (§4.2), `expires_at`, `url_hint null`, `idempotency_key unique`, `superseded_by null`, `version`. `unique (provider, external_id)`. Índice parcial único: **uma sessão `open` por recebível** (`where kind='receivable' and state in ('created','open','processing')`): gerar novo link expira o anterior (US2.1) |
| `payment_gateway_events` | formato da caixa de entrada (§3.1) + `session_id null`, `payment_id null` |
| `payment_refunds` | `id`, `receivable_id`, `original_payment_id`, `provider`, `external_id null`, `amount_cents`, `currency`, `state` (`requested`, `pending`, `succeeded`, `failed`, `canceled`), `reason`, `requested_by`, `idempotency_key unique`, `payment_id null` (o movimento `refund` criado **só quando** `succeeded`). Soma de reembolsos `requested/pending/succeeded` não excede o recebido líquido (verificada com `for update` no recebível) |
| `payment_disputes` | `id`, `provider`, `external_id` (`unique (provider, external_id)`), `payment_id`, `state` (`needs_response`, `under_review`, `won`, `lost`, `closed`; nomes exatos **[confirmar]**), `reason`, `amount_cents`, `currency`, `evidence_due_at`, `opened_at`, `closed_at`, `outcome` |
| `payment_exceptions` | `id`, `kind` (`amount_mismatch`, `currency_mismatch`, `orphan_payment`, `late_payment`, `settle_failed`, `refund_without_payment`, `duplicate_charge`, `unknown_event`, `dispute_open`, `dispute_lost`), `session_id null`, `event_id null`, `details jsonb`, `state` (`open`, `resolved`), `resolved_by`, `resolution`; kinds `dispute_open` e `dispute_lost` (DI-32); `details_redacted_at` para redigir `details` depois de resolvida |
| `jobs` | `id`, `kind`, `dedupe_key unique`, `payload jsonb`, `state` (`queued`, `running`, `done`, `failed`, `dead`), `attempts`, `max_attempts`, `run_at`, `locked_by`, `locked_until`, `last_error`, `created_at`. `claim_token uuid` (novo a cada claim; exigido por `jobs_complete`/`jobs_fail`), `payload_redacted_at`. Funções `jobs_enqueue`, `jobs_claim(p_limit, p_worker, p_lease)` com `for update skip locked`, `jobs_complete(p_id, p_token)`, `jobs_fail(p_id, p_token, ...backoff)`, `jobs_redact`, `payment_exception_redact` (só service role) |

**RLS:** leitura por `has_action('payments.view')` (sessões, reembolsos, disputas) e `payments.gateway` (eventos, exceções, jobs); **sem política de escrita** (tudo por função), como em `payments`.

### 3.5 Loja (Fase 3)

| Tabela | Colunas principais |
|---|---|
| `shop_carts` | `id`, `token_hash bytea unique` (SHA-256 do token do cookie; o token cru nunca é gravado), `market_id`, `country_code`, `region null`, `expires_at`, `last_seen_at`. Sem reserva de stock |
| `shop_cart_items` | `cart_id`, `variant_id`, `quantity int check (1..max)`, `added_price_cents bigint`, `added_price_revision int` (para aviso «o preço mudou»); `unique (cart_id, variant_id)`. Máximo por item é decisão do dono (US3.2), vive em `shop_settings` |
| `legal_document_versions` | `id`, `kind` (`terms`, `privacy`, `returns`), `locale`, `version_label`, `content_hash`, `source_ref` (página do CMS), `published_at`. O aceite referencia uma linha imutável (US3.4) |
| `shop_checkouts` | `id`, `cart_id null`, `market_id`, `state` (§4.1), `currency`, `lines jsonb` (cópia: variante, SKU, nome, preço, quantidade, `price_row_id`, `price_revision`), `subtotal_cents`, `shipping_cents`, `tax_cents`, `tax_included bool`, `duty_estimate_cents null`, `total_cents`, `shipping_rate_id`, `eta_min_days`, `eta_max_days`, `ship_to jsonb`, `customer_email`, `customer_name`, `customer_phone null`, `locale`, `terms_version_id`, `terms_accepted_at`, `idempotency_key unique`, `expires_at`, `paid_at null`, `order_id null unique`, `client_ip_hash`, `created_at`. **Imutável depois de `awaiting_payment`** (trigger permite só mudar `state`, `paid_at`, `order_id`). `check (total_cents = subtotal_cents + shipping_cents + case when tax_included then 0 else tax_cents end)` |
| `shop_orders` | `order_id pk` (FK `orders`), `checkout_id unique`, `market_id`, `currency`, `country_code`, `region`, `locale`, `subtotal_cents`, `shipping_cents`, `tax_cents`, `tax_included`, `terms_version_id`, `terms_accepted_at`, `market_state_at_payment`, `tracking_access` (§D9), `pii_erased_at null` |
| `shop_tracking_codes` | `order_id`, `code_hash`, `expires_at`, `used_at null`, `attempts` (D9 opção c) |
| `shop_invoices` | `order_id`, `number`, `issued_at`, `provider`/`file_ref`, `state` (`pending`, `issued`, `failed`). Emissão manual anexada no MVP (D5); integração automática depois |
| `shop_margin_floors` | `currency` pk, `min_cents`, `version`: piso de margem global por moeda (EUR 1000); escrita só por `shop_margin_floor_set` (`markets.configure`, motivo obrigatório) |
| `shop_economics_log` | log imutável de alterações de `daily_order_cap`, `weekly_order_cap`, `cap_active` e `margin_floor` |
| `shop_settings` | linha única: `daily_order_cap`/`weekly_order_cap` (nulos) com interruptor `weekly_order_cap_active` (teto global **opcional, desligado por padrão**; contagem em `shop_cap_reached()`/`shop_cap_usage()`), `store_paused bool`, `max_quantity_per_item`, `cart_ttl_days`, `checkout_ttl_minutes`, `quote_max_age_days`, `multi_currency_ready` |
| `order_charges` | `id`, `order_id`, `kind` (`shipping`, `tax`, `duty`), `amount_cents`, `currency`, `label`; **recomendada** para que o total do pedido inclua portes (V6, ADR-4). `order_totals` é recriada para somar as cobranças (T3.1) |
| `rate_limit_hits` | `key text`, `window_start`, `count`; função `rate_limit_hit(p_key, p_limit, p_window)` |

**`shop_quote` (SQL, `stable`, integer):** entrada = mercado, país, região, linhas (variante, quantidade); saída (jsonb): `currency`, `lines[{variantId, unitCents, quantity, lineCents, priceRowId, priceRevision}]`, `shipping{rateId, cents, etaMin, etaMax}`, `tax{mode, rules[{ruleId, baseCents, taxCents}], totalCents}`, `duties{mode, estimateCents|null}`, `totalCents`, `blockers[]` (`market_not_open`, `store_paused`, `cap_reached`, `variant_not_sellable`, `destination_not_served`, `shipping_unavailable`, `quote_stale`). Regras: imposto incluído = `round(bruto × taxa ÷ (10000 + taxa))`; imposto somado = `round(líquido × taxa ÷ 10000)`; arredondamento por linha ou por fatura é **configuração e pendência fiscal** (D4, D32, `markets` ganha `tax_rounding_scope` quando o contabilista decidir). Estas fórmulas são **mecânica de dois regimes**, não regra fiscal de nenhum país.

**Funções de sistema (service role):** `shop_cart_*` (criar, definir item, expirar), `shop_checkout_begin(p_cart, p_token_hash, p_ship_to, p_customer, p_terms_version, p_expected_total, p_idem)`, `shop_checkout_attach_session(...)`, `shop_checkout_settle(p_checkout, p_session, p_facts jsonb)`, `shop_checkout_expire(...)`, `gateway_event_process(p_event)`, `pod_send_gate(p_order)`.

### 3.6 Unicidades que garantem idempotência

| Efeito | Garantia |
|---|---|
| Um evento do gateway, um efeito | `unique (provider, event_id)` + `state` processado; reprocessar é no-op |
| Um pagamento, um recebimento | `unique (provider, external_ref)` em `payments`; `idempotency_key = provider:event_id:n` |
| Um checkout, um pedido | `shop_checkouts.order_id unique`; `shop_orders.checkout_id unique`; `settle` devolve o pedido existente |
| Uma tentativa de checkout repetida | `shop_checkouts.idempotency_key unique` (chave do cliente/carrinho + revisão) |
| Uma sessão Stripe | cabeçalho de idempotência do gateway = `checkout:{id}:{tentativa}`; `unique (provider, external_id)` |
| Um pedido pago, no máximo um pedido POD vivo | índice parcial único `pod_orders (order_id) where state not in ('superseded','canceled')`; `reference_id unique` |
| Um reembolso, uma chamada | `payment_refunds.idempotency_key unique` enviada ao gateway |
| Um marco, um e-mail | `jobs.dedupe_key = email:{order}:{marco}` |
| Um país, um estado atual | `market_set_state` com `version` e linha em `market_state_log` na mesma transação |

### 3.7 Produção externa (Fases 1 e 4A)

| Tabela | Colunas principais |
|---|---|
| `pod_providers` | `code pk` (`gelato`), `active`, `environment` (`test`, `live`), `plan` |
| `pod_variant_links` | `id`, `variant_id unique`, `provider`, `product_uid`, `spec jsonb` (px, sangria, orientação), `status` (`draft`, `verified`, `retired`), `version` |
| `pod_variant_destinations` | `link_id`, `country_code`, `status` (`unverified`, `verified`, `unavailable`), `fulfillment_country null`, `evidence`, `verified_at`; `pk (link_id, country_code)` (E1 por produto e destino) |
| `pod_cost_quotes` | append-only: `id`, `variant_id`, `country_code`, `region null`, `currency`, `product_cents`, `shipping_cents`, `shipment_method`, `eta_min_days`, `eta_max_days`, `quoted_at`, `quote_ref`. Histórico com valor antigo e novo (US1.2) |
| `print_files` | `id`, `variant_id`, `media_version_id` (FK `media_versions`), `spec_hash`, `storage_key` (privada), `width_px`, `height_px`, `valid bool`, `reject_reason null`, `created_at`. URL **assinado só no envio** (D11 b) |
| `pod_orders` (4A) | `id`, `order_id`, `provider`, `attempt_no`, `reference_id unique`, `external_id null`, `state` (§4.3), `ship_to jsonb` (cópia), `shipment_method`, `currency`, `billed_cents null`, `last_error`, `blocked_reason`, `sent_by`, `sent_at`, `confirmed_previous_failed_by null` (reenvio), `version` |
| `pod_order_items` (4A) | `pod_order_id`, `order_item_id`, `item_reference`, `product_uid`, `quantity`, `print_file_id`, `file_url_expires_at` |
| `pod_shipments` (4A) | `id`, `pod_order_id`, `carrier`, `tracking_code`, `tracking_url`, `state` (§4.4), `shipped_at`, `delivered_at`, `source` (`manual`, `webhook`) |
| `pod_exceptions` (4A) | `id`, `order_id`, `kind` (`delivery_failed`, `customs_held`, `address_issue`, `returned`, `provider_failed`), `state` (`open`, `resolved`), `opened_at`, `carrier`, `note`, `action_log jsonb` |
| `pod_events` (4B) | caixa de entrada (§3.1) para a Gelato |
| `pod_status_map` (4B) | `provider`, `provider_state`, `internal_state`: **mapeamento por dados**; estado desconhecido vira `pod_exceptions`/evento `ignored`, nunca quebra |

**Integração com `orders`:** `order_items.supply` ganha `external` («Produção externa», V3; alternativa de reutilizar `made_to_order` descartada no ADR-5); a migração recria os CHECKs de `product_variants`, `order_items`, `sale_items` (verificar nome real das constraints) e o enum `Supply` em TS; variantes `external` não têm stock (A7). `order_fulfillments` + `order_fulfillment_items` (com `movement_id` nulo) registram o envio do POD; `order_refresh_status` passa a tratar `external` (V17).

### 3.8 Actions novas

Catálogo `Action.Módulo.Verbo` em `src/lib/shared/auth/actions.ts` **e** `insert into public.actions ... on conflict do nothing` na migração (o `check:consistency` compara os dois). **Nenhuma é atribuída a roles existentes** (o `admin` as tem implicitamente). Entradas novas em `moduleLabels` (`markets`, `shop`, `pod`).

| Ação | Descrição | `requires` |
|---|---|---|
| `markets.view` | ver mercados e critérios | — |
| `markets.configure` | editar parâmetros, preços, portes, impostos, métodos, critérios | `markets.view` |
| `markets.switch` | mudar estado do mercado (D37; o roadmap sugere `shop.markets`, **a validar**) | `markets.view` |
| `shop.view` | ver pedidos e funil da loja | — |
| `shop.manage` | pausar a loja, configurar `shop_settings` (D25) | `shop.view` |
| `payments.gateway` | ver sessões, eventos e exceções; reprocessar | `payments.view` |
| `payments.refund` | **já existe** (V18); passa a executar reembolso por API | `payments.view` |
| `pod.view` | ver vínculos, cotações, pedidos POD | `orders.view` |
| `pod.link` | mapear variação, gerar ficheiro de impressão | `pod.view`, `variants.view` |
| `pod.send` | enviar e reenviar à Gelato | `pod.view`, `orders.view` |
| `pod.cancel` | cancelar na Gelato | `pod.send` |

Custo e margem continuam a exigir `costs.view` (visível só com a ação existente). O catálogo `notification_kinds` ganha: `shop.payment_failed`, `shop.dispute_opened`, `payment.orphan`, `pod.unsent` (pago e não enviado), `pod.failed`, `pod.delivery_issue`, `market.cap_near`, `job.dead`; `NotificationKind` em TS acompanha.

### 3.9 Ligações com tabelas existentes

| Existente | Ligação |
|---|---|
| `orders` | `shop_orders.order_id`; `orders.channel = 'site'`; `orders.currency`; `delivery_address` recebe a cópia da morada; `payment_terms = 'prepaid'` |
| `order_items` | cópia do checkout; `supply = 'external'`; `stage = 'production'` até o envio |
| `receivables` / `payments` | recebível criado no `settle` com a base igual ao total; recebimentos do gateway com `source = 'gateway'` |
| `customers` | achado por `email_norm` ou criado (origem `site`); morada do cliente **não** é atualizada pelo checkout sem consentimento |
| `product_variants` | `pod_variant_links`, `market_variant_prices`; `supply = 'external'` |
| `media_versions` | origem de `print_files` (original privado) |
| `order_portal_links` | a loja usa o acompanhamento próprio (`shop_tracking_codes`); o portal existente (senha) segue para OS manuais (A6, D9) |
| `notifications` | novas `NotificationKind` (§3.8) |

## 4. Máquinas de estados

Regra geral: **estado só avança por função SQL**, que valida a transição, grava a razão e, quando há risco de evento fora de ordem, compara com o **posto** (rank) do estado atual.

### 4.1 Sessão de checkout (`shop_checkouts.state`)

| De | Para | Disparo | Invariante |
|---|---|---|---|
| (nada) | `created` | `shop_checkout_begin` (servidor, após recalcular tudo) | linha imutável salvo estado; aceite de termos presente; mercado `pilot`/`open`; loja e teto OK |
| `created` | `awaiting_payment` | `shop_checkout_attach_session` | existe `payment_sessions` aberta com valor e moeda = checkout |
| `awaiting_payment` | `processing` | evento «pago pendente» (SEPA, Multibanco, etc.) | não conta como recebido |
| `awaiting_payment`, `processing` | `paid` | `shop_checkout_settle` (evento de pagamento verificado) | cria pedido, recebível, recebimento e jobs **numa transação**; `order_id` preenchido uma vez |
| `awaiting_payment`, `processing` | `expired` | job de expiração ou evento de sessão expirada | pagamento tardio posterior abre exceção `late_payment` (§5.9 da Parte 2), nunca é ignorado |
| `awaiting_payment`, `processing` | `failed` | evento de pagamento falhado | cliente volta ao carrinho com itens |
| `paid` | `review` | `settle` não consegue (variante retirada, mercado `closed`) | **dinheiro recebido sem pedido**: exceção `settle_failed`; decisão da equipe (honrar ou reembolsar) |
| `review` | `paid` / (reembolso) | ação da equipe | registrada em `market_state_log`/exceção |

`created` expirado sem sessão, e `awaiting_payment` além do TTL, passam a `expired` pelo job `checkout.expire`.

### 4.2 Sessão de pagamento (`payment_sessions.state`) e o movimento de dinheiro

`created → open → (processing) → succeeded | failed | expired | canceled`. Terminais não retrocedem. Evento de sucesso sobre sessão `expired` é aceito **se** o valor e a moeda coincidem (`late_payment`, decisão em §5.9 da Parte 2). `payments` continua a ser a única fonte do dinheiro recebido: sessão e evento **não** aumentam o recebido; só o movimento `receipt` aumenta.

Transições adicionais da implementação (L18): sessão `created → succeeded` e `expired → succeeded` permitidas (pagamento tardio); `canceled → succeeded` **não** permitida [confirmar na Stripe: cancelamento local contra pagamento já aceito vira exceção `late_payment`]; evento do gateway `received → processing → processed | failed | ignored`, `failed → processing`, sem `processing → received` (evento preso se recupera passando por `failed`); job `queued/failed → running → done | failed | dead`, `dead` sem retorno até existir função de reenfileiramento. O pedido de reembolso nasce sempre `requested`, e o limite é «a reembolsar» (recebido − devido − pedidos abertos), com reembolso bloqueado por disputa aberta ou perdida do pagamento (DI-31, DI-32).

Reembolso: `payment_refunds`: `requested → pending → succeeded | failed | canceled`; o movimento `refund` em `payments` nasce **apenas** em `succeeded` (US2.5, A5). Disputa: `payment_disputes` (identificada por `(provider, external_id)`) com `needs_response → under_review → won | lost | closed`; perda abre exceção e reduz o recebido por movimento próprio **[confirmar tratamento contábil com `financial-auditor`]**.

### 4.3 Pedido POD (`pod_orders.state`)

| Estado | Posto | Entra por |
|---|---|---|
| `pending` | 0 | `pod_send` cria a linha (claim do envio) |
| `submitting` | 5 | chamada em curso (lease com prazo) |
| `submitted` | 10 | API respondeu com identificador externo |
| `accepted` | 20 | (4B) evento «passed»/equivalente, ou confirmação manual |
| `printed` | 30 | (4B) |
| `shipped` | 40 | tracking (4A: colado pela equipe; 4B: evento) |
| `delivered` | 50 | confirmação (4A: equipe; 4B: evento) |
| `failed` | lateral | resposta de erro, `failed` do provedor |
| `cancel_requested` → `canceled` | lateral | `pod.cancel` com confirmação da equipe |
| `superseded` | lateral | reenvio confirmado: a tentativa anterior sai de cena |

Invariantes: (1) **só avança** em posto; evento com posto ≤ atual é ignorado (mas guarda tracking novo); (2) `failed` depois de `shipped` não existe: vira exceção; (3) no máximo uma tentativa viva por pedido (índice parcial); (4) `submitting` com lease vencido é resolvido **consultando o provedor por referência** antes de qualquer reenvio; (5) mapeamento do provedor por `pod_status_map`; estado fora da tabela → evento `ignored` + alerta.

### 4.4 Envio (`pod_shipments.state`) e exceções

`pending → shipped → delivered`. Exceção é **linha à parte** (`pod_exceptions`) com `open/resolved`, aberta a qualquer momento depois de `shipped`: o envio não muda de estado, o indicador de entrega do pedido mostra «com problema» enquanto houver exceção aberta (US4A.5). Ações da equipe (nova tentativa, correção de morada, devolução) entram em `action_log`.

### 4.5 Mercado (`markets.state`)

| De → Para | Quem | Condição |
|---|---|---|
| `closed` ↔ `waitlist` | `markets.switch` | nenhuma venda; captação com consentimento (D36) |
| `waitlist`/`closed` → `pilot` | `markets.switch` | E1 a E11 `met` (E11 pode ser `not_applicable`), campos obrigatórios não nulos (§3.2), pelo menos uma variação `sellable` com porte, ≥ 1 método ativo, moeda permitida (§3.3), razão obrigatória |
| `pilot` → `open` | `markets.switch` | gate de saída do piloto registrado na razão (D38) |
| qualquer → `paused` | `markets.switch` ou `shop.manage` | razão obrigatória; novos checkouts recusados; **pedidos já pagos seguem**; política de envio de pagos em país pausado: ver P8 |
| `paused` → `pilot`/`open` | `markets.switch` | critérios reverificados |
| qualquer → `closed` | `markets.switch` | razão; nada em curso é cancelado |

### 4.6 Indicadores do ERP (pagamento separado do trabalho e da entrega)

Não há status novo em `orders` (A2, A3, V1). O ERP lê **três indicadores derivados**:

| Indicador | Origem | Valores |
|---|---|---|
| Trabalho | `orders.status` + estágio das linhas (`external`: `production` → enviado) | os existentes |
| Entrega | `order_fulfillments`/`pod_shipments` + `pod_exceptions` abertas | `não enviada`, `em trânsito`, `entregue`, `com problema` |
| Pagamento | `receivable_balances.status` + `payment_sessions` + `payment_refunds` + `payment_disputes` | `a aguardar` (sessão aberta, sem recebimento), `parcial`, `pago`, `reembolso a devolver` (existente), `a reembolsar` (reembolso pendente), `reembolsado`, `em disputa` |

Prioridade do indicador de pagamento: `em disputa` > `a reembolsar` > `reembolsado` > `a aguardar` > estados do recebível. Implementado numa **view `shop_order_overview`** (`security_invoker`), que também expõe `ready_to_send` e `send_blockers` (de `pod_send_gate`). Estado visível ao cliente (acompanhamento): `a confirmar pagamento`, `confirmado`, `em produção`, `enviado`, `entregue`, `com problema`, `cancelado`, `reembolsado`, derivado dos mesmos indicadores, sem dado interno.

## 11. Plano de implementação por fase

> Numeração das seções preservada com a lista de requisitos (§5 a §10 na [Parte 2](ecommerce-arquitetura-fluxos.md)). Cada tarefa é pequena (um PR). **Critério de aceite verificável** + **validação**. Onde a coluna «Val.» diz `TC L CC`, rodam os três; migração aplicada acrescenta `DT`; antes de entregar, `FC`. Não há runner de testes: a coluna «Testes» recomenda casos para **Vitest (decisão a confirmar, T0.4)**; até lá, validar por TC/L/CC e verificação manual declarada como tal (nunca «testes passaram»). Fases e decisões referenciam o [roadmap](ecommerce-roadmap.md) por identificador.

Legenda de revisão: **[C]** = crítica. Especialistas: **EI** = `ecommerce-integrations`; **SA** = `security-analyst`; **FA** = `financial-auditor`; **DI** = `data-integrity-auditor`; **SEO** = `seo-specialist`; **UX** = `ux-ui-designer`; **CR** = `code-reviewer`; **TD** = `test-designer`.

### Fase 0 · Gate técnico (6 tarefas)

Sem código de produção (Fase 0 do roadmap). Entrega decisões técnicas e spikes descartáveis.

| ID | Tarefa | Arquivos | Dep. | Aceite | Val. | Crit. |
|---|---|---|---|---|---|---|
| T0.1 | Spike Stripe em Workers: rota descartável (branch, não mergeada) que verifica assinatura com o SDK em `fetch` + `SubtleCrypto` e com verificação manual HMAC | rota temporária; resultado em nota | conta Stripe teste (US0.2) | Worker de pré-visualização recebe evento de teste do Stripe CLI e valida; tamanho do bundle anotado; decide SDK vs `fetch` (ADR-7) | build, execução real declarada | EI, SA |
| T0.2 | Verificar contrato Gelato (lista US0.3) e preencher a tabela de itens `[confirmar]` | doc de fatos | conta Gelato teste | cada item com fonte ou risco aceito; `pod_status_map` inicial; E1 do piloto | — | EI |
| T0.3 | Confirmar capacidades de agendamento: Cron Triggers/Queues no deploy atual? `pg_cron` e `pg_net` no Supabase? | nota de decisão | — | ADR-1 fechado com evidência; plano B (pinger externo) nomeado | — | tech-lead |
| T0.4 | Decisão **Vitest** (e Supabase local para testes de SQL de dinheiro) | proposta de `vitest.config.ts`, script `test`, globs de lint | autorização do dono | decisão registrada; sem instalar antes | — | tech-lead |
| T0.5 | Nomes de segredos e `.env.example` (só nomes, sem valores); varredura do repositório por chaves | `.env.example` | — | lista de variáveis em Parte 2 §7.5 aplicada; varredura sem chaves | FC | SA |
| T0.6 | Decidir mecanismo de versões legais (`legal_document_versions`) e origem dos textos no CMS | nota | D20 | decisão registrada | — | business-analyst |

Paralelo: T0.1, T0.2, T0.3, T0.5 independentes. T0.4 depende só do dono.

### Fase 1 · Catálogo Gelato e mercados (12 tarefas)

| ID | Tarefa | Arquivos | Migração | Dep. | Aceite | Val. | Crit. |
|---|---|---|---|---|---|---|---|
| T1.1 | Actions, enums e erros | `shared/auth/actions.ts`, `shared/markets/types.ts`, `shared/auth/errors.ts`, `moduleLabels` | `..._shop_actions.sql` (insert em `actions`, sem atribuir) | — | `check:consistency` verde; nenhuma role existente alterada | TC L CC | — |
| T1.2 | Núcleo de mercados | `20…_markets.sql`; `shared/markets/*` | `currencies`, `markets`, `market_criteria`, `market_state_log`, `market_upsert`, `market_set_criterion`, `market_set_state` | T1.1 | `closed → pilot` recusado sem critérios; log grava razão e snapshot; `version_conflict` testado | TC L CC DT | **[C]** DI |
| T1.3 | Fornecimento `external` | CHECKs de `product_variants`/`order_items`/`sale_items`; `Supply` em TS; rótulo «Produção externa»; `check-consistency.mjs` | migração que recria CHECKs | — | variação `external` não aparece em stock; demais fornecimentos intactos | TC L CC | **[C]** CR |
| T1.4 | Vínculo e cotações POD | `pod_providers`, `pod_variant_links`, `pod_variant_destinations`, `pod_cost_quotes` | idem | T1.1, T0.2 | cotação nova não apaga a antiga; custo ausente = «Por apurar» | TC L CC DT | DI |
| T1.5 | `PodProvider` (leitura) + adaptador Gelato (produto, cotação) + `fake` | `shared/pod/**` | — | T0.2 | cotação para destino piloto devolve preço e prazo em teste; erro tipado em 4xx/5xx; chave só no servidor | TC L | EI |
| T1.6 | Funções de servidor POD (vincular, validar, atualizar cotação) | `erp/pod/links.functions.ts`, `quotes.functions.ts` | — | T1.4, T1.5 | `pod.link` obrigatório; `costs.view` para ver custo; variação sem vínculo não ativável | TC L | CR |
| T1.7 | Ficheiro de impressão | `print_files`, `erp/pod/files.functions.ts`, reuso de `shared/media` | migração | T1.4 | original pequeno recusa com motivo; original nunca público; URL assinado só sob pedido | TC L CC | SA |
| T1.8 | Preço, porte, imposto e métodos por mercado + portão de margem | `market_variant_prices`, `market_shipping_rates`, `market_tax_rules`, `payment_method_catalog`, `market_payment_methods`; funções `market_price_*`, `market_unit_economics` | migração | T1.2, T1.4 | ativar com preço < custo + porte + taxa + margem falha com valor em falta; MB WAY só `PT` | TC L CC DT | **[C]** FA, DI |
| T1.9 | `shop_quote` (calculadora única) com vetores de teste | função SQL; `shared/markets/quote.ts` | migração | T1.8 | vetores dourados (inclusive/exclusive, arredondamento, porte) conferem | TC L CC | **[C]** FA |
| T1.10 | UI ERP de mercados (lista, ficha, critérios, mudança de estado) | `routes/admin/_app/(erp)/markets/**`, `components/erp/markets/**`, `erp/markets/*.functions.ts` | — | T1.2 | só `markets.switch` muda estado; histórico visível | TC L | UX |
| T1.11 | UI da variação: aba «Produção externa» e preços por mercado | `components/erp/catalog/**` (extensão) | — | T1.6, T1.8 | bloqueio de margem aparece na tela | TC L | UX |
| T1.12 | Estrutura de pastas e regra de lint (service role) preparada | `eslint.config.js` (bloco de restrição) | — | — | importação indevida do cliente de serviço falha no lint | L | CR |

Paralelo: T1.1+T1.3 primeiro; depois T1.2, T1.4, T1.5 em paralelo; T1.8 depende de T1.2 e T1.4; T1.9 de T1.8; UIs (T1.10, T1.11) por último. **Críticas:** T1.2, T1.3, T1.8, T1.9.

**Testes recomendados:** vetores de `shop_quote` e de `market_unit_economics` (inclusive/exclusive, arredondamento, margem justa, margem mínima, custo desconhecido); `market_set_state` com critério ausente, campo nulo, versão velha; MB WAY em país ≠ PT recusado.

### Fase 2 · Pagamento no ERP (11 tarefas)

| ID | Tarefa | Arquivos | Migração | Dep. | Aceite | Val. | Crit. |
|---|---|---|---|---|---|---|---|
| T2.1 | Moeda em dinheiro existente e **auditoria dos agregados** | `receivables/payments/orders.currency`, `source`, `provider`, `external_ref`, `method_detail`; trava `multi_currency_ready`; relatório de consumidores (reports, dashboard, costs, sales, `order_totals`) | migração | — | tudo existente fica `EUR`; lista de agregados que somam sem moeda entregue ao `financial-auditor`; nenhum mercado não-base abre | TC L CC DT | **[C]** FA, DI |
| T2.2 | Tabelas de gateway e `jobs` | `payment_sessions`, `payment_gateway_events`, `payment_refunds`, `payment_disputes`, `payment_exceptions`, `jobs` + funções de job | migração | T2.1 | `unique` de eventos e de `external_ref` ativos; RLS só leitura | TC L CC DT | **[C]** DI |
| T2.3 | Cliente de serviço com allowlist e regra de lint | `shared/supabase/service.server.ts`, `eslint.config.js` | — | — | `rpc` fora da allowlist falha em tipo; import fora dos módulos permitidos falha no lint | TC L | **[C]** SA |
| T2.4 | `PaymentGateway` + adaptador Stripe + `fake` | `shared/payments/**` | — | T0.1 | criar sessão com idempotência, ler, reembolsar, verificar assinatura; erros tipados | TC L | **[C]** EI, SA |
| T2.5 | Funções SQL de pagamento por gateway | `payment_session_create`, `gateway_event_process`, `payments_record_gateway`, `payment_refund_request/confirm` | migração | T2.2 | evento repetido não duplica; valor/moeda divergentes abrem exceção; recebimento pelo recebível bloqueado `for update` | TC L CC DT | **[C]** DI, FA |
| T2.6 | Rota do webhook Stripe e ingestão | `routes/api/webhooks/stripe.ts`, `erp/payments/gateway/webhook/ingest.ts` | — | T2.4, T2.5 | assinatura inválida: 400 e registro; válida: evento gravado antes do 2xx | TC L | **[C]** SA, EI |
| T2.7 | Runner de jobs e rota `tick` + agendamento | `shared/jobs/runner.ts`, `routes/api/jobs/tick.ts`; migração do `pg_cron` com tolerância | migração | T2.2, T0.3 | job reservado por um só worker; falha recua; `dead` gera alerta | TC L CC | **[C]** DI |
| T2.8 | Link de pagamento da OS e indicador | `erp/payments/gateway/links.functions.ts`; UI na OS e em Pagamentos; view do indicador | view | T2.5, T2.6 | valor = saldo no servidor; novo link invalida o anterior; pendente não conta | TC L | CR, UX |
| T2.9 | Reembolso pelo ERP | `refunds.functions.ts`, UI | — | T2.5 | `payments.refund`; não excede o recebido; efeito só após confirmação | TC L | **[C]** FA, EI |
| T2.10 | Painel de eventos, exceções e reprocessamento | `events.functions.ts`, UI | — | T2.6 | `payments.gateway`; reprocessar processado não altera nada | TC L | SA, UX |
| T2.11 | Expiração e conciliação | jobs `payment.expire`, `payment.reconcile`; notificações | kinds | T2.7 | sessão expirada libera o link; divergência Stripe↔ERP vira exceção | TC L CC | DI |

Ordem: T2.1 e T2.3 e T2.4 em paralelo → T2.2 → T2.5 → T2.6/T2.7 → T2.8/T2.9/T2.10/T2.11. Atualizar `docs/modulos/pagamentos.md` e `vendas.md` só depois de D22 e D26.

**Testes recomendados:** assinatura inválida/vazia/antiga; evento duplicado; fora de ordem (reembolso antes do sucesso); valor ou moeda diferentes; pagamento após expiração; reembolso excedente; reembolso parcial duas vezes; falha do gateway não altera saldo; concorrência de dois eventos no mesmo recebível.

### Fase 3 · Loja internacional (15 tarefas)

| ID | Tarefa | Arquivos | Migração | Dep. | Aceite | Val. | Crit. |
|---|---|---|---|---|---|---|---|
| T3.0 | Auditar consumidores de `order_totals` e do recebível automático antes de mexer (V6) | nota ao `financial-auditor` | — | T2.1 | lista fechada de views e funções afetadas | — | FA |
| T3.1 | `order_charges`, `order_totals` estendida, `payment_terms = prepaid`, função interna de criação do pedido da loja | migração | sim | T3.0 | `total do pedido = soma das linhas + cobranças` em todas as views; pedido concluído gera venda correta | TC L CC DT | **[C]** FA, DI |
| T3.2 | Tabelas da loja, `legal_document_versions`, `shop_settings`, `rate_limit_hits` | migração | sim | T1.2 | trigger de imutabilidade do checkout testado | TC L CC DT | DI |
| T3.3 | Leituras públicas por mercado: `shop_markets_public`, `shop_catalog`, `shop_product` (anon, só publicado e habilitado) | funções SQL; `site/shop/catalog.functions.ts` | sim | T1.8, T3.2 | país fechado devolve só aviso; sem custo, margem nem ficheiro | TC L CC | SA |
| T3.4 | Carrinho: cookie, `shop_cart_*`, aviso de preço mudado | `site/shop/cart.functions.ts`, `cart-cookie.ts` | sim | T3.2, T2.3 | token só como hash; quantidade máxima; trocar país recalcula | TC L CC | SA |
| T3.5 | `shop_checkout_begin` + criação da sessão Stripe + `attach` | `site/shop/checkout.functions.ts` | sim | T1.9, T2.4, T3.2 | total = cobrado; destino fechado recusado no servidor; sem aceite não inicia | TC L CC | **[C]** EI, FA, SA |
| T3.6 | `shop_checkout_settle` (cliente, pedido, recebível, recebimento, jobs) | migração | sim | T3.1, T2.5 | repetir devolve o mesmo pedido; falha vai a `review` com exceção | TC L CC DT | **[C]** DI, FA |
| T3.7 | Tratamento dos eventos de checkout no `gateway_event_process` | migração | sim | T3.6 | pago, pendente, falhado, expirado, tardio cobertos | TC L CC | **[C]** EI, DI |
| T3.8 | Acompanhamento: `shop_tracking_codes`, página, código por e-mail (D9) | `site/shop/tracking.functions.ts`, rota | sim | T3.6 | resposta uniforme para código inexistente; sem dados internos; limite de tentativas | TC L CC | **[C]** SA |
| T3.9 | Rotas e componentes da loja (catálogo, produto, carrinho, checkout, obrigado) | `routes/(site)/shop/**`, `components/site/shop/**` | — | T3.3, T3.4, T3.5 | «a confirmar pagamento» até o webhook; carrinho preservado ao falhar | TC L | UX |
| T3.10 | Seletor de país e idioma + lista de espera + país fechado | `waitlist.functions.ts`, componentes | sim | T3.3 | só mercados habilitados; consentimento registrado; sem preço de compra | TC L CC | UX, SA |
| T3.11 | SEO: `hreflang`, canónico, sitemap por mercado habilitado, dados estruturados | rotas e `shared/content/sitemap.ts` (extensão) | — | T3.9, D23 | sitemap só com páginas publicadas e habilitadas; sem versão publicada, 503 mantido | TC L | SEO |
| T3.12 | E-mails de confirmação (job) e aviso de envio | job `email.send`; textos | kinds | T2.7, T3.6 | um e-mail por marco; idioma do pedido | TC L CC | DI |
| T3.13 | Componentes de loja e textos de sistema no CMS | `shared/content/blocks.ts` (registo), `cms/**` | sim | gate G1 a G7 | só depois do gate; versionados no publicado | TC L CC | CR |
| T3.14 | Funil e consentimento (D21) | eventos mínimos | — | D21 | evento só com consentimento onde exigido | TC L | SA |
| T3.15 | Fatura (D5, D33): registro e anexo manual; ganho de gate no `settle` | `shop_invoices`, UI | sim | T3.6 | pedido sem fatura aparece na fila de pendências; numeração fora do ERP | TC L CC | FA |

Críticas: T3.1, T3.5, T3.6, T3.7, T3.8. Paralelo: T3.3, T3.4, T3.10, T3.11, T3.14 depois de T3.2. **Gate do roadmap:** Fase 3 só fecha com Fase 0 e G1 a G7.

**Testes recomendados:** `settle` repetido; `begin` com preço alterado entre carrinho e pagamento (`quote_changed`); destino não habilitado com corpo adulterado; quantidade acima do máximo; moeda do mercado; carrinho sem cookie; token de acompanhamento inválido; total mostrado = total da sessão Stripe (adaptador `fake` captura os `lines`).

### Fase 4A · Produção assistida (9 tarefas)

| ID | Tarefa | Arquivos | Migração | Dep. | Aceite | Val. | Crit. |
|---|---|---|---|---|---|---|---|
| T4A.1 | Tabelas `pod_orders`, `pod_order_items`, `pod_shipments`, `pod_exceptions` e índice parcial único | migração | sim | T1.4, T3.6 | segunda tentativa viva é recusada pelo banco | TC L CC DT | **[C]** DI |
| T4A.2 | `pod_send_gate(order)` e view `shop_order_overview` | migração | sim | T4A.1 | lista de motivos: sem pagamento, morada incompleta, variação sem vínculo, destino não verificado, ficheiro inválido, mercado `closed` | TC L CC | **[C]** DI, EI |
| T4A.3 | `PodProvider` (escrita): criar, consultar, procurar por referência, cancelar | `shared/pod/gelato/**` | — | T1.5, T0.2 | criação com `orderReferenceId` determinístico; busca por referência antes de repetir | TC L | **[C]** EI |
| T4A.4 | Caso de uso `pod_send`: claim SQL, URLs assinadas, chamada, registo | `erp/pod/send.functions.ts` | sim | T4A.2, T4A.3 | clique duplo cria um só pedido; falha 5xx não cria duplicado; guardar `last_error` | TC L CC | **[C]** EI, DI |
| T4A.5 | UI: botão «Enviar à Gelato» com bloqueios, lista de pagos não enviados, alerta de parado | `components/erp/pod/**`, `routes/.../pod/**`, notificação `pod.unsent` | kinds | T4A.4 | botão desativado com motivo; lista por idade e mercado | TC L CC | UX |
| T4A.6 | Tracking manual, `order_fulfillments` sem stock, e-mail de envio | `erp/pod/send.functions.ts`, SQL de envio | sim | T4A.4 | `order_refresh_status` trata `external`; e-mail uma vez | TC L CC | **[C]** DI |
| T4A.7 | Entrega falhada e alfândega | `exceptions.functions.ts`, UI | — | T4A.6 | ações registradas; cliente avisado | TC L | UX |
| T4A.8 | Cancelamento na Gelato com confirmação humana e reembolso coordenado | `pod.cancel` | — | T4A.4, T2.9 | só cancela com confirmação; reembolso por Fase 2 | TC L | **[C]** EI, FA |
| T4A.9 | Reenvio seguro: exige confirmar falha anterior, nova referência `-R{n}`, tentativa anterior `superseded` | SQL + UI | sim | T4A.4 | tentativa nova só com confirmação auditada | TC L CC | **[C]** DI |

Ordem: T4A.1 → T4A.2/T4A.3 em paralelo → T4A.4 → T4A.5, T4A.6 → T4A.7, T4A.8, T4A.9. **Testes recomendados:** sem pagamento; clique duplo; 5xx seguido de repetição; ficheiro expirado; destino sem produção; mercado `closed`; reenvio sem confirmação; cancelamento após `printed`.

### Onda 1 e Fase 6 (5 tarefas)

| ID | Tarefa | Aceite | Crit. |
|---|---|---|---|
| T6.1 | Aplicação do teto semanal por mercado no `shop_quote`/`begin` (`weekly_order_cap`) e mensagem de pausa | checkout no teto responde `cap_reached` sem erro; teto contado por checkouts `paid` + abertos | **[C]** DI |
| T6.2 | Pausa por `shop.manage` e por mercado, testada | pausa bloqueia novo checkout e mantém pedidos pagos | **[C]** DI |
| T6.3 | Separação de ambientes (chaves de teste e reais, `livemode` por evento; descartar evento `livemode` incorreto) | evento de teste não toca dados reais | **[C]** SA |
| T6.4 | Painéis M3, M4, M5 e divergência de custo (fatura Gelato vs cotação) | alerta por destino | FA |
| T6.5 | Checklist do gate de lançamento (`docs`), teste de carga leve | checklist assinado | tech-lead |

### Esboço Fase 4B (5 tarefas, sem detalhar)

T4B.1 rota `webhooks/gelato` e caixa `pod_events` (mecanismo de autenticação **[confirmar]**, rejeitar sem verificação); T4B.2 `pod_status_map` e processador monotônico; T4B.3 job `pod.submit` após `settle` (o `pod_send_gate` continua a ser a única porta); T4B.4 e-mail por marco e alertas (falha, parado, evento desconhecido); T4B.5 reprocessamento e histórico. Críticas todas; EI, SA, DI. Gate de entrada: 4A em uso pelo período do roadmap.

### Esboço Fase 5 (6 tarefas, sem detalhar)

T5.1 pedido personalizado → OS → link de pagamento (`payment_sessions.kind='receivable'` já existe); T5.2 gate de arte aprovada em `pod_send_gate` (usa a aprovação existente da OS); T5.3 devolução e `return_requests`; T5.4 reimpressão com custo (`pod_orders` com `reason`); T5.5 disputas com pacote de evidências; T5.6 exceções entre países. Dependem de D10, D14, D15, D35 e do parecer por país.

**Resumo de tarefas:** Fase 0: 6; Fase 1: 12; Fase 2: 11; Fase 3: 16 (T3.0 a T3.15); Fase 4A: 9; Onda 1/Fase 6: 5; esboços: 4B = 5, Fase 5 = 6. Total detalhado (0 a 4A + Onda 1): **59**.

## 12. ADRs curtos

| ADR | Decisão | Alternativas | Trade-offs |
|---|---|---|---|
| **ADR-1 Fila e trabalho assíncrono** | Tabela `jobs` no Postgres, enfileirada na **mesma transação** do pagamento, acionada por `waitUntil` e por tick de `pg_cron` | Cloudflare Queues; Cron Triggers + varredura; Supabase Edge Functions | Postgres: sem nova infraestrutura, transacional, visível em SQL e no painel, usa `pg_cron` já existente; custa polling e um segredo para o tick. Queues: melhor para volume e isolamento, mas depende de acesso ao `wrangler` e de plano **[confirmar H1]** e perde a atomicidade com a transação do pagamento. Revisitar em 4B se volume exigir |
| **ADR-2 Mercados como dados** | `markets` + tabelas filhas e funções `market_set_state` com critérios | Constantes em código; feature flags soltas | Dados: abrir país sem deploy, auditável (D37, §1.1); custo: validação em SQL e UI de gestão. Código: simples, mas cada país vira release |
| **ADR-3 Onde calcular preço e imposto** | **SQL (`shop_quote`) como fonte única** para checkout e margem; TS orquestra; `TaxCalculator` externo (ex.: Stripe Tax) só se D32 exigir, como extensão com `tax_mode='external'` | Cálculo em TS puro e SQL só valida; duas implementações | SQL: sem deriva entre margem e checkout; dado e regra no mesmo lugar; testes exigem banco local. TS: testável sem banco, mas duplica a aritmética no portão de margem. Stripe Tax: cobre mais jurisdições **[confirmar]**, mas não garante o total mostrado antes da sessão e não substitui parecer |
| **ADR-4 Pedido só nasce após pagamento; estado do pedido** | `shop_checkouts` imutável até o `settle`; `orders` criado já `confirmed` pela função interna; pagamento é **indicador derivado**, não status de pedido | Criar `orders` em `draft` com «a aguardar pagamento» (proposta inicial §3.1); novo status | ERP limpo de abandonos, zero risco de produzir sem pagar, respeita A2; custo: número da OS só no pagamento e função de criação própria (V4, V6), `order_charges` para portes |
| **ADR-5 Fornecimento `external`** | Novo valor de `supply` | Reutilizar `made_to_order` | `external` evita misturar produção interna e externa nos estágios, no stock e nos custos (A7); custo: migração de CHECKs e enum em três tabelas |
| **ADR-6 Service role** | Cliente de serviço único, **só RPC** com allowlist `ServiceRpc`, importável só por módulos nomeados (lint); funções de sistema concedidas a `service_role`; escritas de equipe seguem `has_action` | Funções anon com segredo; service role livre | Allowlist reduz o raio de dano do segredo; custo: manter a lista e o lint. Anon com segredo no SQL espalha lógica de autenticação |
| **ADR-7 SDK Stripe vs `fetch`** | Adaptador atrás de `PaymentGateway`; SDK com cliente `fetch` e verificação assíncrona se T0.1 passar; senão HMAC manual | Só `fetch` desde o início | SDK: cobre tipos e versões de API; custo: bundle e compatibilidade **[confirmar H3]**. A interface isola a escolha |
| **ADR-8 Dinheiro multi-moeda** | Moeda explícita em tudo; trava `multi_currency_ready` até auditoria dos agregados; mercado não-base não abre antes | Converter tudo para EUR na entrada; abrir só EUR | Evita somar moedas em silêncio (V2, V15); custo: auditoria dos relatórios antes da Onda 3 |
| **ADR-9 Webhook: resposta** | Gravar evento, processar na hora com transação única; se o processamento falhar, devolver 2xx e retentar por job; se **gravar** falhar, 5xx | Sempre 2xx rápido e processar só por job; 5xx em qualquer falha | Evita desativação do endpoint por falhas persistentes e mantém a repetição sob controle; custo: sweeper obrigatório e alerta de `failed` |

## 13. Riscos técnicos, [confirmar] e perguntas ao dono

### 13.1 Riscos

| # | Risco | Mitigação no desenho |
|---|---|---|
| RT1 | Somar moedas em relatórios sem moeda (V2, V15) | ADR-8, T2.1, trava |
| RT2 | Total do pedido sem portes inconsistente com recebível e venda (V6) | `order_charges`, T3.0/T3.1 [C] |
| RT3 | Dinheiro recebido sem pedido (`review`) | exceção, painel, decisão humana, alerta |
| RT4 | Gelato aceita pedido mas a resposta se perde | busca por referência antes de repetir; `submitting` com lease |
| RT5 | Segredo de serviço vazado | allowlist, lint, rotação, só servidor |
| RT6 | Dependência do deploy gerido (sem `wrangler` próprio) | ADR-1 com `pg_cron`; T0.3 |
| RT7 | Estados da Gelato desconhecidos | `pod_status_map` por dados; evento desconhecido não quebra |
| RT8 | Regra fiscal inventada em código | impostos só como linhas de dados; abrir mercado exige parecer (E5) |
| RT9 | Regressão em `order_refresh_status` e notificações do pedido por estágio `external` | T1.3, T4A.6 [C]; ler a última definição |
| RT10 | Bundle do SDK Stripe e CPU em Workers | T0.1; interface permite trocar |

### 13.2 Pendências **[confirmar]** técnicas

H1 Cron/Queues no deploy; H2 `pg_net`; H3 SDK Stripe em Workers; H4 limites de CPU/tempo/subpedidos; nomes exatos de eventos e estados do Stripe e da Gelato (lista no §6 da Parte 2); autenticação do webhook da Gelato; comportamento da Gelato com `orderReferenceId` repetido; `btree_gist` no projeto; arredondamento de imposto por linha ou fatura; tratamento contábil de disputa perdida.

### 13.3 Perguntas ao dono (por ordem de bloqueio)

| # | Pergunta | Bloqueia | Decisão do roadmap |
|---|---|---|---|
| P1 | Mercado piloto e política de mercados | `markets` seed, Fase 1 | D28, D1 |
| P2 | Preço com imposto incluído ou somado por região, DDP ou DAP | `tax_mode`, `duty_mode`, `shop_quote` | D4, D31 |
| P3 | Quem emite a fatura e como (manual anexada no MVP?) | `shop_invoices`, gate de lançamento | D5, D33 |
| P4 | Moedas por mercado e arredondamento | `currencies`, trava multi-moeda | D2, D29 |
| P5 | Idiomas por mercado e rotas por idioma | `url_prefix`, `locales`, SEO, textos legais | D20, D23, D30 |
| P6 | Margem mínima (percentual ou absoluta, por mercado) | portão de margem | D18 |
| P7 | Aprovar mudança de regra de Vendas e Pagamentos (canal automático, reembolso pelo gateway) | Fases 2 e 3 | D22, D26 |
| P8 | Em país **pausado**, a equipe pode enviar à Gelato os pedidos já pagos? (roadmap diz «pedidos já pagos seguem» em §1.1 e «não envia novos» em US4B.1) | `pod_send_gate` | §1.1, US4B.1 |
| P9 | Autorizar instalação do SDK `stripe` e do Vitest | T0.1, T0.4, T2.4 | CLAUDE.md §2 |
| P10 | Nome e atribuição das ações (`markets.switch`, `shop.manage`) | `Action.*` | D25, D37 |
| P11 | Política de portes (cotado ou fixo por zona) | `shipping_mode`, `market_shipping_rates` | D3 |
| P12 | Teto de pedidos, quantidade máxima por item, prazo de expiração do checkout | `weekly_order_cap`, `shop_settings` | D38, US3.2 |
| P13 | Acesso ao acompanhamento (código por e-mail ou link) | `shop_tracking_codes` | D9 |
| P14 | Prazo de retenção de dados do cliente e de checkouts expirados | RGPD | D21 |

## 14. Mudanças em relação à proposta inicial ([ecommerce-gelato-pagamentos.md](ecommerce-gelato-pagamentos.md))

| Ponto da proposta inicial | O que muda | Motivo |
|---|---|---|
| §3.1 regra 2: encomenda e conta a receber nascem na criação da sessão, «a aguardar pagamento» | O pedido nasce **no pagamento**; antes existe só `shop_checkouts`. «A aguardar pagamento» é indicador derivado | A2, ADR-4 |
| §7.1 `shop_shipping_quotes` | `market_shipping_rates` (por mercado) + `pod_cost_quotes` (histórico) | A16 |
| §7.2 `payments` com `provider`/`external_ref` | Também `source`, `method_detail`, `currency` e `unique (provider, external_ref)` | V2 |
| §7.3 `pod_events`, `pod_shipments` | `pod_events` e `pod_status_map` só em 4B; 4A ganha `pod_exceptions` | A10, 4A/4B |
| §7.4 ações `shop.view`, `shop.manage`, `pod.*` | Acrescenta `markets.*`; mantém as demais | D37 |
| §4.2 mapa de estados OS «Bloqueada» | Bloqueio é indicador (`blocked_reason`), não status | A3, V1 |
| §6.5 Workers | SDK Stripe só após spike; alternativa HMAC manual | ADR-7 |
| §9.1 EUR fixo | moeda explícita, trava multi-moeda | A16, D29 |

## Documentos relacionados

| Documento | Para que serve |
|---|---|
| [ecommerce-roadmap.md](ecommerce-roadmap.md) | Fonte de escopo e prioridade: fases 0 a 7, mercados habilitados e ondas, MoSCoW, decisões D1 a D39 |
| [ecommerce-arquitetura-fluxos.md](ecommerce-arquitetura-fluxos.md) | Parte 2 deste desenho: fluxos passo a passo, contratos das interfaces, runtime Cloudflare, loja pública e SEO, segurança, observabilidade |
| [ecommerce-gelato-pagamentos.md](ecommerce-gelato-pagamentos.md) | Proposta técnica inicial (fluxos, API Gelato, escolha do gateway, modelo §7); parte superada pelo roadmap e por este desenho (§14) |
| [ecommerce-mcp-ia.md](ecommerce-mcp-ia.md) | Servidor MCP para operar a loja com IA; usa os pontos de extensão deste desenho (funções de domínio com `Caller`/ator de sistema, auditoria) |
