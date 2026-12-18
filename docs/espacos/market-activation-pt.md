# Market activation: Portugal (pilot)

Status: **draft for owner review**. Nothing here was executed. Cap, margin floor, language and currency moved out of the market: see `market-restructure.md` (target model; its Phase A must ship before the PT gate below works as written). No value below is approved unless the Decision column says so. Sources: `supabase/migrations/20261105000100_markets.sql`, `20270103000100_shop_catalog_public.sql`, `ecommerce-roadmap.md` (E1-E11), `ecommerce-decisoes-implementacao.md` (DI-1, DI-6, DI-12).

## 1. Why the store shows nothing

The public store lists only markets in `pilot` or `open`. `PT` exists (seeded) but is `closed`, so catalog and collections are empty. Opening it is an owner act (DI-1).

## 2. How a market works

- Row in `markets` plus 11 rows in `market_criteria` (E1-E11, all `pending` at birth).
- States: `closed`, `waitlist`, `pilot`, `open`, `paused`. Only `pilot`/`open` sell.
- Changes go through SQL functions only: `market_upsert` (`markets.configure`), `market_set_criterion` (`markets.configure`), `market_set_state` (`markets.switch`, or `shop.manage` for `paused`). Every state change needs a reason and is logged (immutable).
- A `pilot`/`open` market cannot have currency, locales, offers, tax/duty/shipping mode or payment methods edited. Configure first, open last. (Today also margin and cap; they become global store settings, see `market-restructure.md`.)
- UI: `/admin/markets` and `/admin/markets/$marketId`. No market creation in the UI (not needed for PT).

## 3. Gate to enter `pilot` (enforced by `market_set_state`)

All must hold or the call fails with `market_criteria_unmet`:

1. `default_locale`, `tax_mode`, `duty_mode`, `shipping_mode` set. **Today** the SQL also requires `min_margin_kind`, `min_margin_value`, `weekly_order_cap` on the market; **after restructure** it requires a margin floor for the market currency instead; the cap is optional and never required.
2. Market currency is active (EUR is).
3. If more than one currency is active, `multi_currency_ready` is on (keep one active for the pilot).
4. E1-E11 all `met` with evidence (E11 may be `not_applicable`).

## 4. Values to decide (owner / accountant)

| Field | Options | Current | Proposal | Decider | Decision |
|---|---|---|---|---|---|
| `tax_mode` | `inclusive`, `exclusive`, `not_collected` | null | open | Accountant (DI-2, E5) | **pending** |
| `duty_mode` | `ddp`, `dap`, `not_applicable` | null | open (PT is inside the EU) | Accountant | **pending** |
| `shipping_mode` | `quoted`, `flat_zone` | null | `quoted` | Owner (P11) | **decided 2026-12-06: `quoted`** (cost from Gelato quote) |
| Minimum margin | global floor per currency (`shop_margin_floors`, after restructure) | market columns null | - | Owner | **decided 2026-12-06: floor 10.00 EUR per unit** (`absolute_cents` 1000; higher is fine). Global, not per market. Without VAT (decided; accountant to confirm) |
| Order cap | global `shop_settings`, rolling windows (after restructure) | market column null | 10 (DI-12, inactive seed) | Owner | **decided 2026-12-06: no cap.** 3 per day is a sales goal, not a limit; the optional global cap stays OFF |
| `default_locale` / `locales` | legal-text languages of the country (after restructure); browsing language is the customer's choice via `$lang` | `pt-PT` / empty | `locales` = `{pt-PT}` | Owner (DI-5) | **decided 2026-12-06: pt-PT legal texts only** |
| `url_prefix` | slug or null | null | - | Owner | **decided 2026-12-06: leave empty** (not used by routing; `/pt` was first chosen, then reverted) |
| `offers` | `authorial`, `custom`, `resale` | `{authorial}` | keep | Owner | **decided 2026-12-06: `{authorial}`** (catalog lists only authorial) |
| `payment_methods` | catalog ids | empty | card, MB WAY (`mb_way` type id still `[confirmar]`) | Owner / Dev | **decided 2026-12-06: card + MB WAY via Stripe**; MB WAY must be enabled in the Stripe dashboard. Gate enforces at least one enabled method with known fees (`payment_method_missing`, `payment_fee_unknown`). Fees are null in production today |
| Currency | EUR now; later customer-selectable, fixed price per currency | `EUR` | - | Owner | **decided 2026-12-06: EUR only for the pilot**; multi-currency is Phase C of `market-restructure.md` |

## 5. Data the market needs besides its own row

The catalog only lists a variant when `shop_quote` could price it. Per product and variant:

| Needed | Table / where | Note |
|---|---|---|
| Active price in EUR for PT | `market_variant_prices` | Price must cover Gelato cost + shipping + gateway fee + min margin, or activation fails |
| Shipping rates | `market_shipping_rates` | Depends on `shipping_mode` |
| Payment method fees | `market_payment_methods` (`fee_bps`, `fee_fixed_cents`) | Missing/unknown fee blocks (`fee_unknown`, DI-23) |
| Verified Gelato link and PT destination | `pod_variant_links` (`verified`), `pod_variant_destinations` (`verified`) | This is E1 evidence; needs real Gelato quote |
| Active product and variant | `products`, `product_variants` | `status = active`, `offer = authorial` |
| Store not paused | `shop_settings.store_paused` | |
| **No active tax rule** | `market_tax_rules` | Current catalog gate treats any active rule as `market_not_open`. Confirm this is intended before creating tax rules |

## 6. Criteria E1-E11 and evidence to record

| # | Criterion | Evidence to write | Owner |
|---|---|---|---|
| E1 | Gelato produces and delivers in PT | Dated quote/test order per product; hub country | Dev |
| E2 | Cost and lead time quoted, dated | Registered quote | Dev / finance |
| E3 | Price and min margin validated in EUR | Margin check per variant | Financial |
| E4 | Currency and rounding approved | EUR, half-up (seeded) | Owner |
| E5 | Tax, DDP/DAP, invoicing resolved | Written accountant opinion | Accountant |
| E6 | Legal texts in pt-PT published | `/termos`, `/privacidade`, cookies live | Lawyer / owner |
| E7 | Payment methods tested (3DS/SCA) | Stripe test-mode run, MB WAY included | Dev |
| E8 | Return and reprint policy | Approved text and process | Owner / lawyer |
| E9 | Support in language and time zone | Channel, hours, owner | Owner |
| E10 | Shipping and customs expectations | Estimate shown at checkout | Ops |
| E11 | SEO by language | hreflang/URLs, or `not_applicable` | SEO |

Evidence must be true. A test database may use "local test" evidence; production must not.

## 7. Review checklist before any write

- [ ] Every row in section 4 has a decision and a decider.
- [ ] Section 5 data exists for at least one real product (otherwise opening shows an empty catalog).
- [ ] E1-E11 evidence is real, or this is a test database.
- [ ] Target database named (test or production). Production only with decided values.
- [ ] Roles have `markets.configure` and `markets.switch`; assigned manually, not auto.
- [ ] Market payment methods linked and fees filled (the gate checks this, `20261108000300_pricing_gates.sql:165-178`).
- [ ] Margin base (without VAT) confirmed by the accountant.
- [ ] Rollback known: `market_set_state` to `paused` or `closed` (needs a reason, logged).

## 8. Activation order (after review)

0. Ship Phase A of `market-restructure.md` (global cap and floor) first; do not write cap or margin on the market row.
1. Configure fields (`market_upsert` or UI) with approved values.
2. Create prices, shipping, payment method fees, Gelato links.
3. Register E1-E11 (`market_set_criterion`).
4. `market_set_state` to `pilot` with a reason.
5. Verify read-only: `select public.shop_markets_public();` returns PT, then `select public.shop_catalog('<PT id>', null, 24, 0);` returns `status: ok` and items.
6. Publish `productRow`/`collections` blocks in `/admin/site` so collections show on the home.

## 9. Open items

- Whether the "active tax rule blocks catalog" gate is intended for the pilot (section 5).
- Margin base is without VAT: accountant to confirm; also whether Gelato cost is net or gross of VAT.
- VAT decision (owner, 2026-12-12): not modelled for now. PT stays `not_collected` (checkout `tax_cents = 0`, margin checks on the gross price); PT rate is 23%, noted only. Revisit after the business activity is opened and the accountant gives the opinion (E5). Net-of-VAT margins, a tax rate on the market and an "IVA incluído" label are NOT built.
- Production `PT` row is still untouched (`closed`, fields null); no write was made.
- All Gelato fields marked `[confirmar]` stay unverified until a sandbox pass.

> Update 2026-12-18: the live-quote path no longer requires the destination to equal the market country; see `shop-destination-vs-market.md`.
