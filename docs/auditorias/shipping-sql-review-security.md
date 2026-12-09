# Shipping method SQL: security review

Scope: `supabase/migrations/20270209000{100,200,300,400}_*.sql`. Static read only; nothing executed against a database. Spec: `docs/espacos/shop-shipping-methods.md`.

Verdict: no critical or high finding. Server-side price recomputation, grants and output whitelisting are correct. Fix the medium items before enabling the flag in production.

## Findings (ranked)

| # | Sev | Where | Issue | Fix |
|---|---|---|---|---|
| M1 | Medium | `200:582-610`, `200:597`, `200:685` | Anon `shop_quote` with the flag on runs economics once per line, then again once per line for each offered option. That is up to 60 calls at 20 lines, each with a loop of up to 1100 iterations over the payment methods. This lets anyone burn CPU with one cheap call. The `set statement_timeout` on nested functions does not shorten the running top-level statement, so only the role timeout applies. | Rate-limit `shop_quote` at the server/edge per IP. Compute economics once per (variant, method), not per option, line and loop. Lower `c_max_lines` for anon if needed. |
| M2 | Medium | `400:115-165`, `400:290` | `pod_shipping_method_override` (`pod.send`) has 3 gaps. (1) It accepts any order: no check on channel `site`, paid, or not canceled. (2) It overwrites an earlier override without keeping history, and the only trace is `by/at` on the row (no audit log row). (3) It bypasses the price-equality check at send. A single `pod.send` user can switch any order to an express method at the owner's cost, and leave no history. | Require `channel = 'site'`, paid (`shop_order_paid`) and not canceled. Reject the call when an override already exists, or append to an immutable log (`order_status_log` or a new log). Consider a separate action (`pod.override`) that is not given to roles automatically. |
| L1 | Low | `400:62-66` | `orders_shipping_guard_trg` is `before update of <cols>`. It does not fire when another BEFORE UPDATE trigger changes these columns on `NEW` without listing them in the UPDATE. | Use a plain `before update` trigger. The function already compares old and new. |
| L2 | Low | `400:56`, `400:159` | The override bypass is a transaction GUC, `app.order_shipping_override`. Any role that can UPDATE `orders` and call `set_config` in the same transaction can bypass the guard. Today only RLS blocks this: `orders` has default Supabase table grants and only a SELECT policy. | Defense in depth: `revoke insert, update, delete on public.orders from anon, authenticated`. Optionally also check `current_user` (function owner) in the guard. |
| L3 | Low | `400:23-24` | `orders_shipping_snapshot` trusts the `checkout:<uuid>` key prefix and `channel='site'` alone. It does not check that the checkout is paid or that currency/market match. This is not exploitable today, because `shop_order_create` is revoked from every role (`20270101000100_order_charges.sql:954`). | Also require `c.state in ('paid','review')`, `c.currency = new.currency` and `c.order_id is null or c.order_id = new.id`. |
| L4 | Low | `200:10`, `200:376`, `200:384`, `200:677`, `300:9` | Several SECURITY DEFINER functions use `search_path = public` without `pg_temp`: `market_unit_economics_calc` (both overloads), `shop_quote_calc` (both overloads) and `shop_checkouts_guard`. Objects are schema-qualified and anon cannot create temp objects through PostgREST, so the risk is low. This matches the older convention. | Use `set search_path = public, pg_temp` on every new or replaced definer function. |
| L5 | Low | `400:140` vs `400:224` | The override treats a pod order with state `failed` as not live, but `pod_send_claim` treats `failed` as live. The override can be applied while a failed attempt still blocks sending. | Use the same set of live states in both functions. |
| L6 | Info | `100:177`, `100:183-185` | `market_shipping_choice_set`: a null `p_version` skips the optimistic lock (this matches the project convention). Turning the flag on or off changes prices for customers, but nothing writes it to `market_state_log` or any audit table. | Require `p_version`, and log the change of the flag. |
| L7 | Info | `400:291` | `pod_send_claim` accepts the stored method without comparing the price when the quote currency differs from the order currency. This is an integrity issue (already in the SQL report), not access control. | Convert the price and compare it, or require a manual send in that case. |

## Verified OK

- **Grants on internal functions**: all are revoked from `public, anon, authenticated, service_role`. This covers `shop_shipping_select`, `shop_shipping_methods_of`, `shop_shipping_candidates`, `shop_shipping_options`, the 6-arg economics, the 6-arg `shop_quote_calc`, `pod_order_method_shipping` and both trigger functions (`100:188-191`, `200:753-754`, `400:361-363`).
- **Old overloads**: the 8-arg `shop_checkout_begin` is dropped (`300:98`). The 9-arg version is granted to `service_role` only (`300:410-412`). The 4-arg and 5-arg `shop_quote` / `shop_quote_calc` / economics overloads are thin wrappers that call the new logic (`200:373-378`, `200:675-679`, `200:747-751`), so no old behavior is still exposed. `CREATE OR REPLACE` keeps their earlier ACLs: anon/authenticated for `shop_quote`, internal for the rest. In `shop_quote`, `p_shipment_method` has no default, so PostgREST does not find an ambiguous overload. `pod_send_claim` stays `service_role` only (`400:366-367`).
- **Permission checks**: `market_shipping_choice_set` and `pod_shipping_method_override` check `has_action` first (`100:167`, `400:125`). They are granted to `authenticated`, and `anon` is revoked.
- **Client-supplied method and price**: the method is only an equality lookup key. Checkout recomputes the options on the server (`300:266`), rejects a method that is not offered with `shipping_method_unavailable` (`300:271`), and bills subtotal + shipping from the server result (`300:352`, `300:361`). `shop_checkouts_guard` checks again that the stored method and price are among the stored options (`300:56-60`), and requires a method when the flag is on (`300:61-64`). The idempotency hash includes the method (`300:231`).
- **Input validation**: `p_shipment_method` is trimmed, limited to 200 characters and rejects control characters in the quote (`200:437`), checkout (`300:155`) and override (`400:128`). No dynamic SQL. Column CHECK constraints also apply (`100:13`, `100:27`, `100:39`).
- **Leakage**: public `shop_quote` returns only `method, shippingCents, etaMin, etaMax`. It drops `quoteIds`, `validUntil` and `quoteCurrency` (`200:733-737`). `shop_checkout_view` uses the same whitelist (`300:390-392`) and is service-role only. On `shop_checkouts`, SELECT is `authenticated` + `shop.view` only (`20270102000100_shop_tables.sql:515-521`). On `orders`, SELECT needs `orders.view`. No anon RPC dumps whole rows.
- **Errors**: they raise fixed codes only, with no table, column or value text.
- **Business note (not a vulnerability)**: since shipping is pass-through, the public `shippingCents` shows Gelato's shipping cost. This is by design.

## Not covered

- Body of `has_action` (assumed to deny when `auth.uid()` is null).
- Mapping of `shipping_unavailable` in `shop_quote_public_code`.
- Settle function's use of the shipping charge.
- `pod_send_payload`.
- TS callers and zod schemas.
- `supabase/tests/L95.sql`.
- Runtime parsing or behavior (no database was available).
