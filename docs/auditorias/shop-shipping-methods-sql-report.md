# Shipping method choice: SQL layer report (rollout steps 1-4)

Status: written, NOT applied to any database, NOT executed. Spec: `docs/espacos/shop-shipping-methods.md`.

## Migrations (new, forward-only)
- `20270209000100_shipping_method_options.sql`: columns, flag, selection functions, flag RPC.
- `20270209000200_shipping_economics_quote.sql`: economics with offered methods, `shop_quote_calc`, `shop_quote`.
- `20270209000300_shipping_checkout.sql`: checkout guard, `shop_checkout_begin` (9 args), `shop_checkout_view`.
- `20270209000400_shipping_orders_send.sql`: order snapshot/guard, override RPC, `pod_send_claim`.

## Columns
- `markets.shipping_method_choice boolean not null default false`.
- `shop_checkouts`: `shipment_method`, `shipping_eta_min`, `shipping_eta_max`, `shipping_options jsonb` (1-2 options), `shipping_quote_ids bigint[]`, `shipping_quotes_valid_until`. Immutable via the existing guard.
- `orders`: `shipment_method`, `shipment_price_cents`, `shipment_eta_min_days`, `shipment_eta_max_days`, `shipment_options`, `shipment_quotes_valid_until` (frozen); `shipment_override_method|reason|by|at` (only via RPC).

## Functions
New (internal, no grants): `shop_shipping_select(jsonb)` (THE selection rule: price asc, etaMax asc, method uid; limit 2), `shop_shipping_methods_of(jsonb)`, `shop_shipping_candidates(market, lines, currency)`, `shop_shipping_options(market, country, lines, currency)`, `market_unit_economics_calc(..., p_methods text[])`, `shop_quote_calc(..., p_shipment_method)`, `pod_order_method_shipping(...)`, triggers `orders_shipping_snapshot`, `orders_shipping_guard`.

New / changed RPCs for the TS developer:
- `shop_quote(p_market uuid, p_country text, p_region text, p_lines jsonb, p_currency text, p_shipment_method text) returns jsonb` (anon, authenticated). The 5-arg form remains (method null). Output adds `shippingOptions: [{method, shippingCents, etaMin, etaMax}]`, `shippingSelected`, `shippingMethodChanged`. `shippingCents` = selected option price. Unknown method falls back to cheapest with `shippingMethodChanged = true`.
- `shop_checkout_begin(p_token_hash bytea, p_revision int, p_idem text, p_ship_to jsonb, p_customer jsonb, p_terms_version uuid, p_terms_accepted boolean, p_ip_hash bytea default null, p_shipment_method text default null)` (service_role). The old 8-arg signature is DROPPED. Null method = cheapest. Errors: `shipping_method_unavailable`, `shipping_method_invalid`, `checkout_blocked`. `shop_checkout_view` adds `shipmentMethod`, `shippingEtaMin`, `shippingEtaMax`, `shippingOptions`.
- `market_shipping_choice_set(p_market uuid, p_enabled boolean, p_version int) returns void` (authenticated, `markets.configure`).
- `pod_shipping_method_override(p_order uuid, p_method text, p_reason text) returns void` (authenticated, `pod.send`): staff pick (D6), only with no live pod order and a current verified quote for every open line; error `shipping_method_unavailable`.
- `pod_send_claim(uuid, uuid, boolean, text)`: signature unchanged. Uses override or stored method when a current quote exists for all lines and (no override) the quoted sum equals `shipment_price_cents` (same currency). Else non-manual raises `pod_shipment_method_missing`; manual falls back to the old 7-day auto-pick. Orders without a stored method behave as before.

New error codes in `src/lib/shared/auth/errors.ts`: `shipping_method_unavailable`, `shipping_method_invalid`, `order_shipping_immutable`. Internal blocker `shipping_unavailable` surfaces publicly as `item_unavailable`.

## Validation done
`npm run check:consistency` (passes), `npm run typecheck` (passes), eslint and prettier on `errors.ts` (pass). Nothing was run against a database; `supabase/tests/L95.sql` was written, not executed (pure rule, defaults, grants only).

## Could not verify / residual risks
- SQL never parsed by Postgres (no local DB). Migrations 2-4 were assembled from the previous function bodies by script with exact-match patches; review diffs against the originals.
- Performance: flag-on quote runs economics once per line plus once per line per offered option (up to 60 calls at 20 lines) under a 3s statement timeout.
- Mixed quote currencies across cart lines produce no options (shipping unavailable).
- Quote-time options are ranked on raw quote-currency shipping; converted prices keep the order except possible rounding ties.
- A price drift at send blocks the automatic send (per the brief) although spec section 7 says the owner absorbs; staff must use manual send or the override.
- Price compare at send is skipped when the quote currency differs from the order currency.
- `orders_shipping_snapshot` keys on `idempotency_key = 'checkout:<uuid>'` (the settle function's format); other order inserts get nulls.
- Margin check for each offered option uses full per-line economics at the stored product price; selection is still per cart, not per variant.
- No checkout reuse across a quote refresh when `validUntil` or prices changed (a new checkout is created).
- TS side, ERP review queue UI, scheduled quote refresh and pt-PT texts are not part of this work.

## Fix round (reviews in `shipping-sql-review-*.md`), migrations edited in place, still nothing applied or run on a DB
Signatures changed since the first report:
- `shop_checkout_begin(..., p_ip_hash bytea default null, p_shipment_method text default null, p_expected_shipping_cents bigint default null)` (10 args; the 8-arg is dropped, no 9-arg exists). Mismatch raises `shipping_price_changed`, nothing is created. Reuse compares method and total only.
- `market_shipping_choice_set(p_market uuid, p_enabled boolean, p_reason text, p_version int)`: version and reason required, refused (`market_transition_invalid`) while the market is `pilot` or `open` (pause it first), writes `market_state_log`.
- `pod_shipping_method_override(p_order uuid, p_method text, p_reason text, p_version int)`: action `pod.shipping_override` (added to SQL and `actions.ts`, not assigned to any role); site, paid, not cancelled/completed, stored method present, no live pod order (same list as the claim); bumps `orders.version`; audit row in new immutable `order_shipping_overrides`.
- `shop_shipping_options` dropped. New internal `pod_priced_quotes(variant, country, env, provider, current_only)` is the single priced-quote source for offers, economics and send.
- `pod_send_claim`: stored/overridden method is never re-picked. Latest recorded verified quote (expired allowed) is enough; drift never blocks and is stored on `pod_orders.shipment_quoted_cents|charged_cents|drift_cents`. No quote at all: returns `{status: blocked, blockers: [pod_shipment_method_missing]}` (no raise, so the marker persists) and sets `orders.shipment_blocked_reason/at` (cleared on success or override). Manual, resend and reprint share the rule.

Finding status
- H1/H2/code 1-2/integrity 1-4: fixed (not tested).
- Override gaps (M2, code 4, integrity 5, L5): fixed.
- Flag RPC audit/version/state guard (code 3, L6): fixed. Note: the literal shipping_mode guard (no active prices) would make the flag impossible to enable on a live market, so the guard is "market not pilot/open".
- M3 (cart blocked by own two): fixed. With the flag on the line loop no longer runs economics; per-option economics decides, failing options are dropped, none left blocks with `shipping_unavailable` plus the mapped cause.
- M4 (one quote source) and `shipping_quote_ids` = charged rows: fixed via `pod_priced_quotes` (economics filters by its ids; ids come from the per-option economics `quote_id`).
- M5 / code 5: fixed (`p_expected_shipping_cents`). Code 6, 7, 8: fixed (UTC validUntil, collate parens, function dropped).
- M1 / code 10 perf: reduced, not eliminated: at most one economics call per (variant, option) plus one candidates call, no economics in the line loop (was up to 80 calls). Rate limiting per IP for anon `shop_quote` must be done in the TS/Cloudflare layer: NOT done here. No load test.
- L1, L3 (state in awaiting_payment/processing/paid/review/expired instead of strictly paid, because settle inserts the order before it marks the checkout paid; currency must match), L4, integrity 7-8 (eta order and order option checks): fixed.
- Deferred: L2 (revoke table writes on `orders`, risk to existing clients), L6 financial (actual Gelato cost on `pod_orders`: needs provider payload, TS), L8 (FX buffer on non-base shipping, documented only), integrity 9 (quote ids on orders), 12 (TS must always send the method explicitly), code 9 (currency scope: both sides now use the same helper rows but currency selection logic is duplicated), code 11 (`db:types` after apply).
- L95.sql: header corrected; H1/H2 fixtures NOT written (need a gate-clean paid order, verified link, print file and quotes; unverifiable without a DB).
- Validation run: `npm run check:consistency` passes; typecheck/eslint/prettier see below in the hand-back. SQL never parsed by Postgres: highest remaining risk.
