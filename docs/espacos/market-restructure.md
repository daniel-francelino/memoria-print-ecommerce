# Market restructure: country, language, currency

Status: **design proposal, nothing implemented or executed**. Owner decisions in section 0 are fixed; everything else is a recommendation. Unverified facts are marked `[confirmar]`. Migrations are new files only; existing ones are never edited.

## 0. Owner decisions (fixed)

1. Market = destination country only.
2. **3 orders per day is a sales GOAL, not a limit** (corrected 2026-12-06: it was misread as a cap). The store must never stop selling because it sold a lot. The order-cap mechanism stays as an optional global safety valve, **OFF by default** (switch off, no value), usable later to protect a pilot or a Gelato/ops bottleneck. The goal itself is a later dashboard metric, not enforced. No weekly limit.
3. Minimum profit **floor** per unit: 10.00 EUR (`absolute_cents` = 1000; higher is fine). Global store setting. Non-EUR floors are **10 EUR converted at the reference rate** (decided 2026-12-06, D6; section 5). Margin is computed **without VAT** (decided, accountant to confirm).
4. Language is a customer choice independent of country.
5. Currency: start EUR-only. Later the customer picks the currency, **any currency in any country** (decided 2026-12-06), and is **charged in it**. Currencies are **released one at a time, store-wide** (EUR first; refined 2026-12-06): a currency is either released or not, and only released ones appear in the selector. Language and currency are both chosen from one Amazon-style dropdown menu on the storefront (country, language, currency as three independent controls). Prices are registered **per currency, fixed** (e.g. 29.90 EUR, 29.90 USD), so the storefront price equals the Stripe charge exactly. The owner accepts some loss from exchange differences in exchange for price control.
6. Still valid: Portugal pilot first; shipping `quoted`; card + MB WAY via Stripe; offers `authorial`; `tax_mode = not_collected` only (an active `market_tax_rules` row makes the catalog gate answer `market_not_open`); tax/duty values pending the accountant.

## 1. Problem and target model

Today `markets` mixes country concerns with store-wide ones (cap, margin) and ties language and currency to the country. A shopper cannot pick language or currency apart from the country, and cap and margin are configured and counted per market.

| Concern | Today | After |
|---|---|---|
| Delivery coverage, shipping, tax/duty, payment methods and fees, state, E1-E11 | `markets` + children | unchanged, `markets` |
| Order cap | `markets.weekly_order_cap`, else `shop_settings.weekly_order_cap_default`; counted per market (`20270105000100_shop_checkout.sql:296-306`, `20270121000100_shop_cap_pause.sql:65-88`) | `shop_settings`, counted store-wide, daily + weekly |
| Minimum margin | `markets.min_margin_kind/value` (`20261105000100_markets.sql:32-33`) | `shop_margin_floors` (one row per currency), store-wide |
| Language | `markets.locales/default_locale/url_prefix`; UI language already free via `$lang` (`src/routes/(site)/_store/route.tsx`) | customer choice via `$lang`; market keeps only legal-text languages (section 6) |
| Currency | `markets.currency`, one per market; prices keyed `(market, variant)` and must equal it | `markets.currency` = default currency; currencies are released store-wide with `currencies.active`; prices keyed `(market, variant, currency)`; the customer picks among the released ones (section 7) |

Findings that shape the design:
- `shop_settings` **already** has `weekly_order_cap_default` (default 10) and `weekly_order_cap_active` (default false), and `shop_settings_set` already accepts them (latest body `20270202001900_customer_settings_switches.sql`). Only the per-market counting and per-market column are wrong for the new rule.
- Margin is read in one SQL place, `market_unit_economics_calc` (`20261108000100_market_pricing.sql:354, 392-393, 429, 459, 469`), plus the non-null check in `market_set_state` (`20261108000300_pricing_gates.sql:148`). `shop_variant_public_price` runs it in strict mode on every read (`20270103000100_shop_catalog_public.sql:62`), so raising the floor, or a drifting reference rate, hides variants that fall below it automatically.
- No admin screen edits the cap outside the market form; `shopSettingsPatch` (`src/lib/shared/shop/schemas.ts:15-37`) carries the cap keys but no UI uses them.
- Prices are `market_variant_prices` with a `currency` column already, unique active/draft per `(market_id, variant_id)` (`20261108000100_market_pricing.sql:71-75`); `market_active_prices_gate` and `shop_quote_calc` reject a price whose currency differs from the market (`price_currency_mismatch`, lines 592 and `20261109000100_shop_quote.sql:129`).

## 2. Data model

Phase A (EUR-only, steps 1-8 of section 10): one additive migration, safe on existing rows (PT/GB/US/CA are `closed`, no live prices).

`shop_settings` (singleton, `version`-locked) gets `daily_order_cap int null check (between 1 and 100000)` (null = no daily limit). Existing `weekly_order_cap_default` means "weekly cap (rolling 7 days)"; `weekly_order_cap_active` is the master switch for both. No rename (would break types and old bodies); doc and UI carry the meaning.

`shop_margin_floors` (new): `currency char(3) primary key references currencies(code)`, `min_cents int not null check (between 0 and 100000000)`, `version int`, `updated_at`, `updated_by`. RLS select `markets.view`; writes only via `shop_margin_floor_set`. A currency with no row has no floor: pricing fails closed with `margin_unset` (existing code path).

`shop_economics_log` (new, immutable like `shop_pause_log`, trigger `shop_block_change`): `id`, `field` (`daily_order_cap`, `weekly_order_cap`, `margin_floor`), `currency null`, `old_value`, `new_value`, `reason` (1..300), `actor_id`, `created_at`. RLS select `shop.view`.

One-off data migration (version-guarded so a re-run cannot clobber later edits): `shop_settings`: `daily_order_cap = 3`, `weekly_order_cap_default = 21`, `weekly_order_cap_active = true`; `shop_margin_floors`: `('EUR', 1000)`. Values are owner-decided; markets are closed, so activating the cap sells nothing. The `version` is read at write time, not hard-coded `[confirmar]`.

`markets`:

| Column | Decision |
|---|---|
| `weekly_order_cap` | deprecate: no longer read or writable (removed from `market_upsert` allowlist). Kept (all null); drop in a later migration after one release. |
| `min_margin_kind/value` | deprecate the same way (the per-currency floor replaces them). Kept null. |
| `default_locale`, `locales` | keep, narrowed meaning (section 6) |
| `url_prefix` | deprecate: not used by routing; stays nullable/unique; no UI; drop later. `shop_markets_public` may keep it until the TS type goes. |
| `currency` | keep: default (first) currency of the market |

Phase C (multi-currency, section 7): no `market_currencies` table (D15): the release flag is `currencies.active`, store-wide, and `currencies.exponent` is constrained to 2, so zero- and three-decimal currencies are impossible by constraint; per-currency fees in `payment_method_fees (method, currency)`; `market_settings.fx_buffer_bps`; unique indexes on `market_variant_prices` re-created as `(market_id, variant_id, currency)` (new migration drops/creates the indexes; old migration untouched); `shop_carts.currency`; `fx_reference_rates`; `payment_fx_records`; per-currency payment fees (7.6).

## 3. SQL functions, RLS, permissions (Phase A)

| Function | Change |
|---|---|
| `market_unit_economics_calc` (only definition `20261108000100_market_pricing.sql:255`) | Redefine by `create or replace` copying the body; replace the 5 `m.min_margin_*` reads with the floor of the price currency (`shop_margin_floors`, `absolute_cents`). No row -> `margin_unset`. Everything else byte-identical. **Critical** |
| `market_set_state` (latest `20261108000300_pricing_gates.sql:106`) | Replace `min_margin_kind/value/weekly_order_cap is null` with: floor row exists for `m.currency`, and nothing about the cap: the cap is optional and never required to open a market. Keep every other gate. Error stays `market_criteria_unmet`. |
| `market_upsert` (latest `20261108000300_pricing_gates.sql:10`) | Remove `weekly_order_cap`, `min_margin_kind`, `min_margin_value` from `allowed` and from the pilot/open lock list. |
| `shop_market_cap_reached(p_market)` (`20270121000100_shop_cap_pause.sql:65`) | `create or replace` to count store-wide; signature kept so `shop_quote` is **not** redefined. New `shop_cap_reached()` holds the logic; the old function delegates. |
| `shop_checkout_begin` (only definition `20270105000100_shop_checkout.sql:85`) | Redefine from that body; replace lines 296-306 with the global lock and count. **Critical** |
| `shop_settings_set` (latest `20270202001900_customer_settings_switches.sql:8`) | Add `daily_order_cap`. Still `shop.manage`, version-locked. |
| `shop_margin_floor_set(p_currency text, p_cents int, p_reason text, p_version int)` (new) | Guard `markets.configure` (the action that owned margin before; **no new action**, so no `actions.ts` change). Upserts `shop_margin_floors`, version check, reason required, writes `shop_economics_log`. grant `authenticated`. |
| `shop_quote`, `shop_catalog*`, `shop_markets_public` | unchanged in Phase A |

Optional dedicated permission for the floor: add `Action.Shop.Economics` in `src/lib/shared/auth/actions.ts` and SQL per `docs/fundacoes/roles-and-actions.md`, not auto-assigned, then `npm run check:consistency`. Default: reuse `markets.configure`.

RLS: new tables are read-only to clients; writes only through the functions above; truncate revoked as for `shop_pause_log`.

## 4. Global cap

| Item | Design |
|---|---|
| Unit | Two limits: `daily_order_cap` (3, rolling 24 h) and `weekly_order_cap_default` (21, rolling 7 days); both checked, null daily disables only the daily check. Rolling windows, not calendar days: no timezone ambiguity. The weekly limit alone would allow 21 in one day, hence the daily one. |
| Counting | Same rule as today minus the market filter: `shop_checkouts` with `created_at >= now() - window` and `state in ('processing','paid','review')` or (`created`/`awaiting_payment` and `expires_at > now()`). Holds count, so concurrent buyers never exceed the cap. Counted by `created_at` as today, not `paid_at` `[confirmar: owner accepts]`. |
| Concurrency | One lock `pg_advisory_xact_lock(hashtextextended('shop_cap:global', 0))` (today `shop_cap:<market id>`). Serializes all begins store-wide for the transaction; fine at 3/day. Taken after the idempotent-reuse check, as today. |
| At cap | `shop_checkout_begin` returns `{status:'cap_reached'}` (no error); `shop_quote` adds blocker `cap_reached` and hides prices (existing behavior, now store-wide). The bag message must say it applies to all countries. |
| Admin visibility | Limits card shows limits, live counts (24 h / 7 d) and next free slot (oldest counted checkout + window); counts via a new read function guarded `shop.view` `[confirmar name]`. |
| Differences from today | Store-wide, not per market; two windows, not one; the market column no longer overrides; `shop_quote` blocks every market at once. |
| Known risk | An anonymous visitor can hold slots with unpaid checkouts for `checkout_ttl_minutes` (31). With cap 3, three abandoned checkouts block the store for 31 min (D4). |

## 5. Global margin floor

| Item | Design |
|---|---|
| Value | EUR: 1000 cents. Semantics unchanged: `price - cost - fee >= required`, `required = value` (`market_margin_required_cents`, `20261108000100_market_pricing.sql:222`). Floor, not target. |
| Per variant | Evaluated per variant at quantity 1, worst current Gelato quote, worst enabled payment method (`market_price_meets`, lines 233-240). Shipping `quoted` is pass-through (`v_charged`); the fee applies to price + shipping. |
| Minimum price | `min_price_cents` = price at which floor and fees hold; the pricing screen already shows `shortfall_cents`. Approx. (cost + fixed fee + floor) / (1 - fee_bps/10000). |
| Per currency | **Decided 2026-12-06: the floor is 10 EUR converted at the reference rate for non-EUR currencies (D6).** Only the EUR row is stored; non-EUR floor is derived in the gate (Phase C) and moves with the rate, so the drift report (7.5) matters more. Superseded recommendation, kept for context: a fixed owner-set floor per currency. Reasons: a converted floor moves with the rate and breaks gate stability; each currency price is a deliberate fixed number anyway; no FX rule is hard-coded. Alternative: derive from EUR at the reference rate (D-FX, owner/accountant). A currency with no floor row cannot be priced. |
| Floor changes | Raising: variants below it disappear from the catalog automatically (strict gate on read) and `market_price_activate` rejects them. Lowering: allowed with reason, logged (D3). The old "margin locked while pilot/open" lock is dropped (store-wide value). |

## 6. Language

| Item | Design |
|---|---|
| Customer choice | Selector in the shell (exists: `onLanguageChange` in `src/routes/(site)/_store/route.tsx`), values `SUPPORTED_LANGUAGES = pt, en, es` (`src/lib/shared/language.ts:5`). Independent of country and currency. |
| Mapping to `$lang` | URL segment `$lang` wins; `rememberLanguage` stores the choice (`StoredKey.Language`). Resolution: URL > stored > `Accept-Language` > market `default_locale` primary subtag > `pt` (today `fallbackChromeLanguage`: stored > header > first supported). Only the market default step is new. |
| Content fallback | Requested language, then `pt`, then the ERP value; empty never renders (`docs/espacos/shop-content-i18n.md` section 4). Product/collection translation stays there. |
| New role of market fields | `locales` = languages with approved, published **legal texts** for that country (E6); `default_locale` = fallback legal language and first-visit hint. They no longer restrict browsing language. |
| Legal/checkout | `shop_checkout_begin` validates the accepted terms version against `m.locales`, else `[default_locale]` (`20270105000100_shop_checkout.sql:217-223`). Rule: the shopper accepts terms in the language shown if it is in `locales`, else in `default_locale` (the storefront fetches and shows that version). **Locale format mismatch**: legal versions and `shop_checkouts.locale` use `pt-PT` (`^[a-z]{2}(-[A-Z]{2})?$`), the UI uses `pt`; a `pt -> pt-PT` mapping per market is needed `[confirmar]` with owner/lawyer. It can live in TS; no SQL change. |
| `url_prefix` | Deprecated, unused. |
| Out of scope | Product/collection translation, legal wording, hreflang SEO (E11 `not_applicable` until multi-language URLs are indexable). |

## 7. Currency

### 7.1 What exists

- One currency per market; one price per `(market, variant)` in that currency; Gelato quotes must match (`currency_mismatch`, `20261108000100_market_pricing.sql:332`); fees compared with `fee_currency = m.currency`.
- Checkout uses **Stripe Checkout Sessions** (`src/lib/shared/payments/stripe/endpoints.ts:2`); `payment_sessions.amount_cents/currency` must equal the checkout total and currency; a webhook amount/currency divergence opens `payment_exceptions` (`ecommerce-arquitetura.md` section 3.4).
- MB WAY is constrained to PT and EUR (`payment_method_catalog_mb_way_pt_eur`, `20261108000100_market_pricing.sql:30-33`): it is never offered in another currency.
- `market_settings.multi_currency_ready` blocks opening a market while more than one currency is active (`market_set_state`). Finance aggregates are not currency-safe; D-FX is open (`docs/espacos/ecommerce-auditoria-agregados.md` section 5).

### 7.2 Recommended design: fixed per-currency prices (main option)

| Piece | Design |
|---|---|
| Sellable currencies | `currencies.active` (store-wide release flag, one currency released at a time, `multi_currency_ready` gate). The customer chooses among the released ones for the selected country; the choice is stored on the cart (`shop_carts.currency`, default market currency) and copied to `shop_checkouts.currency` (already exists, line 313 of the checkout migration). |
| Prices | `market_variant_prices` already has `currency`; key becomes `(market_id, variant_id, currency)`, one active price per currency. The price-vs-market currency checks become price-vs-released-currency checks (`currency_not_released`). Same functions (`market_price_set`, `market_price_activate`, `market_price_retire`), same draft/active/log flow. EUR prices are untouched. |
| Stripe | The Checkout Session is created in the checkout currency with our fixed integer amounts (no Stripe-side conversion, so Adaptive Pricing must be off for these sessions `[confirmar]`). Stripe `currency_options` is only needed if the adapter moves to Stripe Price objects; with inline `price_data` it is not `[confirmar adapter]`. The server recalculates totals in the checkout currency; browser amounts are ignored. |
| Payment methods | Filtered by currency via `payment_method_catalog.allowed_currencies` (existing); MB WAY drops out for non-EUR. |
| Fees | Fixed fee is stored with a single `fee_currency` today. Non-EUR fees live in `payment_method_fees (method, currency)`; legacy catalog columns still apply for their own `fee_currency` (`payment_method_fee_resolve`, also used by `market_set_state`) `[confirmar Stripe fee schedule per currency and card region]`; missing fee fails closed (`fee_unknown`). |
| Shipping | `quoted` pass-through in the checkout currency. Gelato quote currency: the adapter takes a `currency` input (`docs/espacos/gelato-integration.md`); whether Gelato quotes, invoices and bills in USD/GBP `[confirmar]`. |

### 7.3 Margin gate per currency

- Gate runs per `(variant, market, currency)` using the floor of that currency (section 5).
- Cost side: use the Gelato quote in the price currency when present and live; otherwise the EUR quote converted at the reference rate (7.4) plus an owner-set buffer `fx_buffer_bps` for the conversion cost and drift `[confirmar Stripe conversion fee]`. If neither is available: `cost_unknown` / new `fx_rate_missing`, fail closed.
- The buffer is applied only to non-EUR currencies. Unset buffer means non-EUR pricing is blocked (`fx_buffer_unknown`), same fail-closed pattern as `fee_unknown`.
- Existing strict gate on read hides a variant when it drops below the floor, so a rate move can remove a product from sale without manual action (see 7.5 for alerts before that happens).

### 7.4 Reference rate and bulk-fill tool

`fx_reference_rates (base, quote, rate_micro bigint, as_of, source, entered_by)`: rate stored as integer micro-units, never float. Source (manual entry by the owner, or a public daily feed) is open `[confirmar: owner/accountant]`. The rate is used **only** for suggestions, the cost conversion in 7.3 and alerts; it never sets a charged amount.

Admin tool "Preços por moeda" (read-only suggestion, owner reviews, then saves):
1. Choose target currency (and market scope).
2. For every active EUR price: suggestion = EUR price x rate, then the rounding rule (default: round **up** to the next price ending in .90; configurable ending, direction up/nearest) `[owner]`.
3. Each row also shows the minimum price for the floor (`min_price_cents`), status (`ok` / `below_minimum` / missing cost), and a differ-from-current marker. Rows below the floor are highlighted and not selectable until edited.
4. Owner edits any amount, then saves as **drafts** through `market_price_set`; activation goes through `market_price_activate`, which runs the gate. Suggestion function is read-only (`stable`, guarded `markets.view` + `costs.view`), no writes.
5. Batch save may use one function that loops the existing set function; permission stays `markets.configure` `[confirmar current guard of market_price_set]`.

### 7.5 Drift alert and report

- Daily job `[confirmar scheduler: pg_cron or tick as in docs/espacos/gelato-integration.md]` or on-demand report: for each active non-EUR price compute economics at the current rate; list margin vs floor.
- Two bands: **warning** (margin within a configurable band above the floor, `[owner]`) shown on the markets dashboard and in the price screen; **blocked** (below the floor): already hidden by the strict gate, listed with the shortfall and a suggested new price.
- The report is read-only; re-pricing is a deliberate owner action via 7.4.

### 7.6 Settlement, refunds, disputes (Stripe facts `[confirmar]`)

| Topic | Design |
|---|---|
| Settlement | Customer pays in USD/GBP; Stripe converts to the settlement currency (EUR payout) at its rate plus a conversion fee, unless a balance in that currency is kept `[confirmar]`. The owner accepts the resulting loss; it enters the margin only through `fx_buffer_bps` (7.3) as a safety margin, not as an exact figure. |
| Per-order storage | New append-only `payment_fx_records` (one per payment, written only by service-role webhook processing, never on the immutable `shop_checkouts`): `checkout_id`/`payment_id`, `presentment_currency`, `presentment_amount_cents` (= our order total in that currency), `settled_currency`, `settled_gross_cents`, `stripe_fee_cents`, `settled_net_cents`, `provider_rate_pres_to_settled` (decimal text, if Stripe exposes it), `reference_rate_settled_to_pres_micro` and `reference_as_of` at order time (what our gate assumed). Settlement amounts may arrive after the payment event (balance transaction) `[confirmar]`. Field names against Stripe test mode before coding. |
| Webhook | Validates amount **and currency** against the checkout (already the rule); the presentment currency now varies per order, the expected currency is `shop_checkouts.currency`. |
| Refunds | By API against the original payment, in the original currency, never above the charged amount `[confirmar]`; `payments` stay immutable. EUR cost of the refund can differ from the EUR originally settled and Stripe's conversion fee may not be returned `[confirmar]`: record the difference in `payment_fx_records` (refund row), do not edit the sale. |
| Disputes | Amount in the charge currency; dispute fee in a currency set by Stripe `[confirmar]`; store both. |
| Rate directions | The two stored rates run in opposite directions. `provider_rate_pres_to_settled` is Stripe's `exchange_rate` and multiplies the presentment amount to get the settled amount `[confirmar]` against a test-mode charge. `reference_rate_settled_to_pres_micro` is 1 settled unit in presentment units times 1,000,000. Invert one before comparing when calibrating `fx_buffer_bps`. |
| Pending and expiry | `payment_fx_pending` rotates (never-tried first, then least recently tried, via `payment_fx_attempts`) with a per-run cap, so stuck items cannot starve others; window 14 days. An unrecorded item leaving the window raises one deduplicated `payment_exceptions` row (`settle_failed`, reason `fx_record_expired`); backfill by calling the pending function with a larger window. |
| Dispute balance transactions | Every balance transaction of a dispute (withdrawal, reversal, fee refund) is its own row, unique per `balance_transaction_id`; open or recently closed disputes stay listed so later entries are captured. Fee-only movements may have zero gross. |
| Reader safety | The settlement reader requires a Stripe secret key, resolves it through the same key versus `APP_ENV` check as the gateway, and rejects any object whose `livemode` differs from the key. |
| Accounting | Revenue, FX gain/loss and refund FX treatment, and whether reports show per currency or in EUR, are accountant decisions (D-FX, D10). Reports currently sum cents without currency: **multi-currency must not open before `ecommerce-auditoria-agregados.md` items are done** (`multi_currency_ready`). |

Review: critical zone; `financial-auditor`, `ecommerce-integrations`, `data-integrity-auditor`, `security-analyst`.

### 7.6b Two data sources, two jobs (recommendation, 2026-12-06)

| Source | Used for | Limit |
|---|---|---|
| Reference rate (recommended: ECB daily reference rates, EUR base, free, no key; availability and terms `[confirmar]`; Google has no official FX API, so it is not used) | Before any sale: suggest per-currency prices (7.4), derive the non-EUR floor (section 5), drift alerts (7.5) | Daily mid-market rate; not the rate Stripe applies; never sets a charged amount |
| Stripe data per order: charged currency and amount from the event; fees, applied exchange rate, converted amount and net from the payment's `balance_transaction` (may need an API retrieve and may arrive after the payment event `[confirmar]`) | After each sale: real margin in EUR per order, reports, accounting, refunds (`payment_fx_records`, 7.6) | Cannot answer pre-sale questions (no sale exists yet) |

Calibration of D9: after the first non-EUR sales, compare the ECB rate at order time (`reference_rate_settled_to_pres_micro`) with the rate Stripe applied (`provider_rate_pres_to_settled`); the observed gap plus Stripe's conversion fee sets `fx_buffer_bps` from real data instead of a guess. Until then non-EUR pricing stays blocked (`fx_buffer_unknown`).

### 7.7 Rejected here

Charging via Stripe automatic conversion (Adaptive Pricing) with EUR as the only registered price: rejected by the owner because the storefront cannot show the exact amount before the session. Display-only conversion remains available for informational use but is not planned.

## 8. Admin UI and storefront

Admin (reuse `src/components/shared/{ui,admin}`; pt-PT copy; strings via constants):

| Screen | Change |
|---|---|
| `/admin/markets/$marketId` (`src/components/erp/markets/market-form.tsx`) | Remove cap and margin fields. Language fields relabeled "Idiomas dos textos legais". Hide `url_prefix`. Phase C: enabled currencies list. |
| `/admin/markets` (index) | New "Limites da loja" card next to `store-pause-card.tsx`: daily cap, weekly cap, master switch, live counts, margin floor per currency (amount, reason on change), `version` conflict handling. Gate hint: a market cannot enter `pilot` until limits and a floor for its currency exist. Separate route optional `[confirmar]`. |
| Pricing screens | Margin label "Mínimo da loja". Phase C: currency column/filter, "Preços por moeda" tool (7.4), drift report (7.5). |

Storefront (behavior only):

| Control | Behavior |
|---|---|
| Country | Header "A comprar em <País>" + selector from `shop_markets_public`, replacing `defaultOpenMarket` (first market, `src/lib/site/shop/open-market.ts`). Carts are per market (`cart_market_mismatch`): changing country with items asks to confirm and starts a new cart. |
| Language | Existing selector; independent of country and currency. |
| Currency | Selector shown from the start, in the same menu as language: lists only **released** currencies (today only EUR, so one option; more appear as each is released with prices, fees and floor). Phase C: changing currency re-prices the cart; all prices shown are the registered fixed prices and equal the charge; changing currency with items re-prices the cart (variants with no price in that currency become unavailable and are flagged). |
| Cap reached | Message for all countries `[confirmar copy]`. |

## 9. Impact map

| Area | Files |
|---|---|
| SQL (new migrations) | Phase A: `shop_settings` column, `shop_margin_floors`, `shop_economics_log`, `shop_margin_floor_set`; redefine `market_unit_economics_calc`, `market_set_state`, `market_upsert`, `shop_checkout_begin`, `shop_market_cap_reached`, `shop_settings_set`. Phase C: `currencies.active`, `payment_method_fees`, price index/guard changes, `shop_carts.currency`, redefine `shop_quote_calc`, `shop_variant_public_price`, catalog/product/cart functions, `shop_checkout_begin`, `market_active_prices_gate` (checks EUR prices and the market's own currency only, so a broken foreign-currency price never blocks EUR operations), fees per currency, `fx_reference_rates`, `payment_fx_records`, suggestion/report functions |
| Generated types | `src/lib/shared/database.types.ts` via `npm run db:types` after the migration is applied |
| Shared TS | `src/lib/shared/markets/{schemas,rules,types,unit-economics}.ts` (+ tests), `src/lib/shared/shop/schemas.ts`, payments (`src/lib/shared/payments/stripe/*`, Phase C) |
| ERP TS | `src/lib/erp/markets/{types,schemas,markets.functions,pricing*}.ts`, new settings functions near `src/lib/erp/shop/customer-switches.functions.ts`, `market-form.tsx`, limits card, Phase C price tool |
| Site TS | `src/lib/site/shop/{catalog-types,open-market,catalog-queries,cart*,checkout*}.ts`, country/currency selectors, terms locale mapping |
| SQL tests | `supabase/tests/L10.sql`, `L31.sql:92,282-283`, `L51.sql:115` and any L28-L33 setting market margin/cap; `supabase/seeders/dev/004_shop_pilot.sql` |
| Docs | `market-activation-pt.md`, `ecommerce-gate-lancamento.md` (lines 87, 100: cap seed 10 per market), `ecommerce-decisoes-implementacao.md` (DI-4 one currency per market, DI-6, DI-12), `ecommerce-arquitetura.md` (markets and `shop_settings` rows), `ecommerce-auditoria-agregados.md` (D-FX), `shop-content-i18n.md` (role of `locales`); `docs/modulos/pagamentos.md` / `vendas.md` only if a rule changes (grep found no per-market cap or margin text there) |

`market-activation-pt.md` needs: section 3 gate point 1 (market fields replaced by global limits and floor); section 4 rows `min_margin_*` and `weekly_order_cap` (now global: 21 per week, 3 per day, 10.00 EUR floor), `url_prefix` (it says `pt`; owner left it empty; field deprecated); sections 2 and 7 text; the payment-method open item in sections 7 and 9 is resolved: `market_set_state` enforces `payment_method_missing` / `payment_fee_unknown` (`20261108000300_pricing_gates.sql:165-178`).

## 10. Implementation plan

No automated test runner exists: report only what was actually run; `npm run build` is never run. Do not apply anything to production without owner authorization.

| # | Step | Acceptance | Validation | Zone |
|---|---|---|---|---|
| 1 | Migration: `shop_settings.daily_order_cap`, `shop_margin_floors`, `shop_economics_log`, seed values | Applies on a copy; existing rows intact | `npm run check:consistency`, SQL review | review: `data-integrity-auditor` |
| 2 | `shop_margin_floor_set`, `shop_settings_set` daily key | Version conflict, reason required, log row, `markets.configure` only | consistency, `db:types`, typecheck | review |
| 3 | Redefine `market_unit_economics_calc`, `market_set_state`, `market_upsert` | PT EUR economics identical when floor = old margin; `margin_unset` without floor row | adapted SQL tests, `db:types` | **CRITICAL** (price): `code-reviewer` + `financial-auditor` |
| 4 | Global cap in `shop_checkout_begin` + `shop_market_cap_reached` | 30 parallel begins across two markets never exceed 3 per 24 h / 21 per 7 d; `cap_reached`, no error | SQL concurrency test (extend `L31`) | **CRITICAL** (checkout): `code-reviewer` + `ecommerce-integrations` + `data-integrity-auditor` |
| 5 | TS: schemas, rules, types, functions; `db:types` | No references to removed fields | `npm run typecheck`, `npm run lint` | normal |
| 6 | Admin: limits card, market form | Version-conflict path; live counts; copy via constants | typecheck, lint, format:check, browser | `design-review` |
| 7 | Storefront country selector + legal locale mapping | Cart reset on country change; terms language rule | typecheck, lint, browser | `code-reviewer`; checkout touch is critical |
| 8 | Docs updates (section 9) | No contradiction with `pagamentos.md` / `vendas.md` | `format:check` | normal |
| 9 (Phase C) | Close D-FX and the aggregate audit; confirm Stripe/Gelato `[confirmar]` items in test mode | Written owner/accountant decisions | n/a | owner + accountant |
| 10 (Phase C) | `currencies.active` release, `payment_method_fees`, `fx_buffer_bps`, price key `(market, variant, currency)`, `shop_carts.currency`, quote/catalog/cart/checkout redefinitions, fees per currency | EUR behavior unchanged; USD price equals session amount; MB WAY absent in USD | SQL tests, typecheck, lint, Stripe test mode | **CRITICAL**: `ecommerce-integrations`, `financial-auditor`, `data-integrity-auditor`, `security-analyst`, `code-reviewer` |
| 11 (Phase C) | `fx_reference_rates`, bulk-fill tool, drift report | Suggestions never write; below-floor rows not saveable | typecheck, lint, browser | financial review |
| 12 (Phase C) | `payment_fx_records` + webhook/refund handling | Settlement and refund FX recorded; idempotent | Stripe test mode | **CRITICAL** |
| 13 (later) | Drop `markets.weekly_order_cap`, `min_margin_*`, `url_prefix` | Nothing reads them | grep, typecheck | after one release |

Steps 1-4 ship together before any market opens.

Migration order (all `20270203…`): 0100 tables, 0200 economics, 0300 global cap, 0400 admin reads, 0500 `currencies` public read, 0510 `fx_reference_rates`, 0600 multi-currency core (`payment_method_fees`, `fx_buffer_bps`, calc, gate, `market_set_state` fee check per currency, `fx_rate_age_hours`), 0610 shop (quote, catalog, cart), 0620 checkout, 0700 currency-safe aggregates, 0800 `payment_fx_records`.

Rate age: the economics result of a non-EUR calc carries `fx_as_of`; `fx_rate_age_hours(base, quote)` is read-only. No age limit is enforced (owner decision).

Production data changes made on 2026-12-06 (data, not migrations): `payment_method_catalog` card 280 bps + 25 cents EUR and mb_way 150 bps + 25 cents EUR, both linked and enabled to the closed PT market; 2 rows in `payment_method_fee_log`.

## 11. Risks, rollback, open decisions

| Risk | Mitigation / rollback |
|---|---|
| Redefining large functions by copy drifts | Copy verbatim, change only the margin reads; diff review; SQL tests first. Rollback: new migration restoring the previous body (old migrations untouched). |
| Global lock serializes checkouts | Fine at 3/day; revisit if the cap grows. |
| Cap held by abandoned checkouts | D4. |
| Floor lowered by mistake | Reason + log; raising reverts automatically via the strict gate. |
| Deprecated columns still read by old tests/seeders | Update tests and `004_shop_pilot.sql` in steps 3-4. |
| Rate move silently removes products or erodes margin | Strict gate hides below floor; warning band and report (7.5). |
| Settlement FX loss larger than the buffer | Owner accepted some loss; buffer + monitoring from `payment_fx_records`; pause a currency by setting `currencies.active = false` (non-EUR prices outside the market's own currency are then ignored by the gate and refused at quote/checkout). |
| Reports mix currencies | Do not open a second currency before the aggregate audit and D-FX. |

| # | Decision | Decider | Recommended default |
|---|---|---|---|
| D1 | Cap is an optional safety valve, off by default; 3 per day is only a goal; weekly cap dropped | Owner | **Decided 2026-12-06** |
| D2 | Count by `created_at`, holds count | Owner | Keep |
| D3 | Floor editable while markets are open, with reason | Owner | Yes |
| D4 | Abandoned unpaid checkouts hold cap slots for 31 min | Owner | **Moot while the cap is off** (default); relevant only if the cap is turned on |
| D5 | Floor permission: reuse `markets.configure` or new `Action.Shop.Economics` | Owner | Reuse |
| D6 | Floor per currency | Owner / accountant | **Decided 2026-12-06: 10 EUR converted at the reference rate** |
| D7 | `pt` -> `pt-PT` legal mapping; languages with approved legal texts | Owner / lawyer | **Decided 2026-12-06: pt-PT only** |
| D8 | Reference rate source, rounding rule, warning band | Owner | **Decided 2026-12-06: ECB daily reference rates (EUR base; availability and terms to confirm before coding); round up to .90**; feed provider and warning band still open |
| D9 | `fx_buffer_bps` value and who bears Stripe conversion cost | Owner / Stripe `[confirmar]` | Required before any non-EUR price; none assumed Calibrate from real Stripe `balance_transaction` data vs the reference rate (7.6b). |
| D10 | Revenue, FX gain/loss, refund FX treatment; per-currency vs EUR reporting | Accountant (D-FX) | Record differences separately; decide before Phase C |
| D11 | Tax/duty values and invoicing in other currencies | Accountant | `not_collected` for the pilot; nothing for other currencies invented |
| D12 | Stripe: charge/settle currencies, conversion fee, fees per currency, Adaptive Pricing off, MB WAY enabled in dashboard | Dev + owner | Verify in test mode before Phase C |
| D13 | Gelato: quote/invoice currency (USD/GBP native or EUR only) | Dev + owner | Verify in sandbox; until then convert with buffer |
| D14 | Margin base: price without VAT | Owner / accountant | **Decided 2026-12-06: without VAT**; accountant to confirm; also whether Gelato cost is net or gross of VAT |
| D15 | Currency choice: any currency in any country; released one at a time store-wide | Owner | **Decided 2026-12-06**; consequence for Phase C: prices and fees needed per currency for every country sold to; implemented as `currencies.active` + per-currency prices and fees, no `market_currencies` |
