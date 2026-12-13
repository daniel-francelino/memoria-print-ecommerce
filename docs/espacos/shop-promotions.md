# Shop previous price (derived strikethrough)

Status: implemented behind one switch, OFF: the database setting `previous_price_display` (default false, read by the SQL function; the app has no flag of its own). SQL migrations `20270211000100` and `20270211000200` are applied to production with the switch off. Supersedes the earlier manual "reference price" design (Option A): no hand-typed original price exists.
Gate: both switches OFF in production until the legal sign-off (section 9). Critical zone (price): review by `ecommerce-integrations` and `financial-auditor`.

## 1. Decision

The shop may show a struck-through previous price only when the current price was reduced, and the previous price is computed from the price history the shop really applied. Staff cannot type or edit it. The charged price never changes: it is the active `market_variant_prices` row (Stripe, cart, quote, checkout, orders, margin gate keep using it).

Legal basis to be confirmed by a jurist (not settled here): EU Directive 98/6/EC art. 6a (Omnibus, 2019/2161), PT DL 109-G/2021, CJEU C-330/23 (Aldi Sud). Prior price = lowest price applied in the 30 days before the reduction. Similar "genuinely offered price" rules: UK, US FTC 16 CFR 233, Canada.

## 2. Verified current state

- One `active` row per (market, variant, currency): `20270203000600_multi_currency_core.sql:11-14`. Columns `price_cents`, `activated_at`, `retired_at`: `20261108000100_market_pricing.sql:52-70`.
- Active row is immutable except retire (`market_variant_prices_guard`, `20261108000100:154-170`); retired rows are fully immutable; no delete or truncate (`:146-152`); `on delete restrict` everywhere.
- Browser roles have `select` only; writes go through `market_price_set/activate/retire` (security definer, `prices.update`): `20261108000100:1081-1088`, `20270203000600:517-585, 593-669`.
- `activated_at`/`retired_at` are set with `now()` inside those functions only. The guard does not block editing `activated_at` of an active row (hardening in section 5).
- Log `market_variant_price_log` (`set`/`activate`/`retire`, actor, previous price) is append-only: `20261108000100:77-92, 138-144`. Audit trail, not the interval source.
- In a `pilot`/`open` market, activating over an existing active row raises `market_transition_invalid` (`20270203000600:625-629`). A live price change is therefore retire, then activate: a gap with no public price exists. Gaps carry no price and are ignored by the rule.
- Public visibility needs market state `pilot`/`open` and store not paused (`shop_catalog_gate`, `20270103000100:11-29`). `market_state_log` (immutable) records transitions with `created_at`: `20261105000100:68-79`.
- Public price: `shop_variant_public_price(variant, market, currency)` (`20270203000610:356-400`) returns the active price only if the POD link and the margin gate are OK. Quote, cart and checkout use it (`shop_cart_add` stores `added_price_cents`/`added_price_revision`, `:608-640`).
- Read models: `shop_catalog` 6-arg and `shop_product` 4-arg are the real bodies (`20270210000100_product_slugs.sql:232-298, 306-374`); the 5/3/4/2-arg versions are SQL wrappers. Catalog item = `fromPriceCents` (min over variants); product = `variants[].priceCents`.
- App: `catalogItemSchema`/`productVariantSchema` (`src/lib/site/shop/catalog-types.ts:86-111`) are non-strict zod objects, so an extra key is safe. Server functions cache 30 s (`catalog.functions.ts:33`). Cards: `product-card.tsx:138-141` (also fed by listing/showcase `buyable`, `showcase-join.ts:114`). Product page: `product-detail.tsx:48-50, 64-66`; picker row `variant-picker.tsx:76`. Favorites list builds its own `fromPriceCents` from `shop_product` (`20270202001000_customer_favorites.sql:105`).
- JSON-LD: `seo.ts:199-222` uses `variants[].priceCents` only. POS reads `product_variants.price_cents` (`src/lib/pdv/sell/pos.functions.ts`), not the market price.
- Flag pattern: `TRANSLATED_PRODUCT_CONTENT_READY = false` (`seo.ts:15`) with a test asserting `false`.

Conclusion: existing rows already give a reliable, immutable history per (market, variant, currency). No new table is needed. No backfill: history starts at each row's real `activated_at`. Never insert fake past prices.

## 3. Rule (single source: SQL)

Scope: per (market, variant, currency). Other markets, currencies or variants never contribute. Integer cents; price excludes shipping.

Definitions, for the active row `cur` at time `T`:

- Run: consecutive rows of the same price (re-activation of the same price) form one run. `A` = `activated_at` of the first row of the run, `P` = its price. Re-activating the same price must not reset the reduction.
- Public periods = times the market was `pilot`/`open` according to the full `market_state_log` timeline, minus store pauses (`shop_pause_log`). Applied interval of an earlier row = its `[activated_at, retired_at)` clipped to the public periods. `A` is the first public instant at or after the first activation of the run.
- Window = `[A - 720 h, A)`, fixed 30*24 h (not calendar days, DST-proof); display limit is also 720 h.

`previousPriceCents` = `R` when all hold, else `null`:

1. Display window: `A <= T < A + 720 h` (`T < A` returns null).
2. Coverage: the whole window lies inside one public period (no closed, paused or store-paused time in it) and the earliest applied interval starts at or before `A - 720 h`. Products with less than 30 days of history show nothing (default; legal question L2).
3. `R` = lowest `price_cents` among earlier rows (outside the current run) whose applied interval overlaps the window.
4. `P < R` (strict). Equal or higher shows nothing.

`R` is frozen at the reduction (`A`), never recomputed against `T`; only the display limit depends on `T`.

Edge cases (decided):

| Case | Result |
|---|---|
| 30 for long, then 24.99 | `~~30.00~~ 24.99` for 30 days |
| 25, then raised to 30 | nothing (30 is not below 25) |
| 25, then 30, then 24.99 within 30 days | `R` = 25: `~~25.00~~ 24.99` |
| 25 (40 d), 30 (3 d), then 28 | `R` = 25, 28 is not below: nothing (blocks raise-then-discount) |
| 30, 24.99, back to 30, 24.99 again within 30 days | `R` = 24.99: nothing |
| 30, 24.99, then 22 | `R` = 24.99 (lowest in window): `~~24.99~~ 22`. Progressive-reduction reading (art. 6a(4): keep 30) is NOT used in v1; it is looser, needs jurist approval (L3) |
| Re-activate same price after retire | same run, `A` unchanged |
| Price set while previous retired (gap) | gap ignored; if no applied interval overlaps the window, nothing |
| Prices applied before the market was public | ignored (before `S`) |
| Current price changes | new row, new evaluation; old reference gone |

Rule fixes in the implementation (supersede the text above where they differ):

- Only public periods (market `pilot`/`open`, store not paused) count as applied; a window containing other time shows nothing (L7, L9).
- A card shows a reference only when every priced variant has one, or the product has a single variant (L8).
- The window is a fixed 720 h (30 x 24 h), the display limit is 30 days; both live in SQL, mirrored in TS as `PREVIOUS_PRICE_WINDOW_HOURS` and `PREVIOUS_PRICE_DISPLAY_DAYS` (`previous-price.ts`) and asserted in the test.
- Ordering is deterministic (ties broken by id).
- `at < A` returns null.

Persistence: shown from `A` until the price changes or the display limit. Both are owner decisions (section 9).

## 4. API shape

- New internal function `shop_variant_previous_price(variant, market, currency, at timestamptz) returns int`: stable, security definer, `set search_path = public`, `revoke all ... from public, anon, authenticated` (same as `shop_variant_public_price`, `20270203000610:694`). The `at` argument exists only so SQL tests can control the clock; shop functions pass `now()`.
- It returns a value only if `shop_variant_public_price(...)` is also non-null.
- `create or replace` the existing 6-arg `shop_catalog` and 4-arg `shop_product` (same signatures and grants, no new overloads, wrappers untouched): add `previousPriceCents` (number or null) to each catalog item and each variant.
- Catalog card: shown only if every priced variant of the product has a valid reference (or it has a single priced variant); the value is the lowest of those references. Otherwise null, so a card never suggests a drop when the product's lowest price rose. Product page variants keep their own values.
- Do not touch `shop_variant_public_price`, `shop_quote`, cart, checkout, Stripe, margin gate.
- App: `previousPriceCents: centsSchema.nullable().default(null)` in both schemas. The app has no flag: the database switch is the only control, and the display keeps the value only when it is above the current price (defense in depth). Mirror the two day constants in TS and SQL and compare them in `check:consistency` if cheap.
- Raw RPC exposes the derived number to anon-key callers even with the flag off. It is public, non-secret data; accepted.

## 5. Data design

- Source: `market_variant_prices` (intervals), `market_state_log` (public start), `market_variant_price_log` (audit, cross-check in tests). No new history table, no stored reference.
- Migration also: `create or replace` the guard to forbid changing `activated_at` once set (evidence integrity). New index `market_variant_prices (market_id, variant_id, currency, activated_at) where activated_at is not null`.
- Immutability and burden of proof: rows are never deleted (triggers). Retention: keep forever until the jurist gives a period; document "never purge pricing history". A read-only staff function that returns the intervals and the computed reference for a variant (permission `prices.view`-class, decide) lets the owner answer a regulator.
- Operational notes: a test activation inside a public market (even 0.01) lowers the reference for 30 days (safe direction: suppresses). Tax-mode changes between rows are not compared (L5).

## 6. Site impact

- Product page: `<s>` previous price next to the current price for the selected variant, desktop and mobile sticky price. Picker rows unchanged.
- Cards (catalog, listing, favorites cards): same for the cheapest variant, next to "from". Favorites list, if it uses its own card, stays on current price in v1 unless the owner wants it.
- Bag, checkout, emails, orders: current price only. No percentage badge in v1.
- JSON-LD: `offers.price`, `lowPrice`, `highPrice` stay current prices. Do not add list-price markup in v1 (`seo-specialist` to decide later).
- Copy (D24: no "promoção"). Proposal, owner decides: visible small label on the product page and a screen-reader label on cards. pt-PT "Preço anterior" / en "Previous price" / es "Precio anterior"; accessible text "Preço anterior: 30,00 €". Texts go into `shop-texts.ts` (pt, en, es).
- POS: unaffected (reads `product_variants.price_cents`).

## 7. Work packages

- WP1 (SQL, blocker): migration `2027MMDD......_previous_price.sql`: guard hardening, index, `shop_variant_previous_price`, new bodies for `shop_catalog` (6-arg) and `shop_product` (4-arg), grants. Then `npm run check:consistency`, `npm run db:types`.
- WP2 (SQL tests, parallel with WP1 design, needs WP1 to run): `supabase/tests/L96.sql`.
- WP3 (types and schemas, after WP1 shape is fixed): `src/lib/site/shop/catalog-types.ts`, flag constant, mapper that drops the field when OFF.
- WP4 (UI, after WP3): new small `PreviousPrice` component in `src/components/site/shop/`, used by `product-card.tsx`, `product-detail.tsx`; texts in `shop-texts.ts`.
- WP5 (parallel with WP3/WP4): Vitest tests, doc updates (`shop-content-i18n.md` P3 gap, `ecommerce-roadmap.md` D24 note, `pagamentos.md`/`vendas.md` only if text conflicts).
- WP6 (optional, later): ERP preview in market pricing ("activating this price will/will not show a previous price until X") and the staff history function.

## 8. Tests

SQL (`supabase/tests/L96.sql`, rolled back, local DB only, direct inserts with back-dated `activated_at`): every row of the section 3 table; coverage < 30 days; gap longer than 30 days; same-price re-activation; before public start; two currencies and two markets isolated; display limit boundary; guard blocks editing `activated_at`; grants (not callable by anon); tied variants on a card; `shop_variant_public_price`, `shop_quote` and cart totals identical with and without history; margin gate verdict unchanged.
Vitest (`--pool=forks`): schema accepts missing/null/number; flag OFF drops the value; display component renders `<s>` and label only when `previous > current`; JSON-LD `offers.price` equals the current price and never the previous one; checkout/Stripe amount builders never read `previousPriceCents`.
Browser (manual): layout, pt/en/es copy, no layout shift.

## 9. Risks, legal questions, owner decisions

Legal questions for the jurist/accountant (not a lawyer's answer):
- L1. Is the 30-day lowest-price rule, applied per variant and market, enough in PT, and in UK/US/CA if those markets open?
- L2. Rule for products on the market less than 30 days: national law may allow a shorter period. Default: show nothing.
- L3. Progressive reductions (art. 6a(4)): may the first reference be kept? v1 uses the stricter lowest-in-window.
- L4. Is a bare strikethrough an "announcement of a price reduction", and is the label wording enough? Can a percentage badge be added later?
- L5. Tax-inclusive vs exclusive changes between prices, and shipping, in the comparison.
- L6. Required retention period and form of evidence for pricing history; maximum duration a reduction may be shown.

- L7. Time with the market closed, paused or unpublished is excluded from the history and a window containing it shows nothing: is that the right treatment, or may it count as applied?
- L8. Is the reference required at product level or at card (cheapest variant) level?
- L9. A 30-day window that is mostly a gap (no public price) for long stretches: is partial coverage acceptable or must it show nothing?

Owner decisions:
1. Display limit after a reduction (recommend 30 days).
2. Visible label versus strikethrough only, final pt-PT/en/es copy.
3. Show on favorites cards: yes or no.
4. Who can read the history function (permission).
5. Switches ON only after L1-L9 are answered in writing.

Activation checklist:
1. Legal sign-off L1-L9 in writing.
2. Benchmark the catalog queries (`shop_catalog`, `shop_product`).
3. Browser check in pt, en and es.
4. Database switch `previous_price_display` on (section 10).

Risks: wrongly shown strikethrough is a consumer-law exposure (hence flag OFF and strict rules); an unexpected hide (raise then lower) is a support question, solved by the ERP preview (WP6); cache of 30 s can show a reference up to 30 s late; the rule reads three tables per variant (cheap, indexed, inside the existing 3 s timeout).

## 10. Activation (DB switch)

Setting `shop_settings.previous_price_display` (boolean, default `false`) gates `shop_variant_previous_price`: while off, every card and variant returns `previousPriceCents = null`. Turn it on only after the legal sign-off (L1-L9), through the normal settings write (`shop.manage`): `select public.shop_settings_set('{"previous_price_display": true}'::jsonb, <current shop_settings.version>);`. Turn it off the same way with `false`. This switch is the only control: no deploy is needed to turn it on or off.

Open legal questions that SQL cannot settle: (a) `shop_pause_log` exists only since `20270121000100`, so earlier store pauses and any `store_paused` changed directly in SQL are not in the timeline; (b) whether time with the market closed or paused should only be excluded (done) or should also invalidate the whole window (done: a window containing such time shows nothing); (c) a price activated while the market is closed counts as applied only from the reopening.
