# Live shipping quote: data integrity review

Scope: `supabase/migrations/20270216000100_shipping_live_quote.sql` (abbreviated `M`) and `docs/espacos/shop-live-shipping-quote.md`, compared with the applied `20270209000100..0400`, `20270212000200/0300` and `20270115000100`/`20270120000100`. This was a static review only. No SQL was run. `20270217*` was out of scope.

Verdict: **do not apply yet.** One blocking defect makes the live path fail every time it runs. Two more blocking items affect price confirmation and the send path.

## Blocking

**B1. The live branch of `shop_checkout_begin` fails at runtime with `column reference "s.cart_id" is ambiguous` (42702).**
`M:494` declares `s public.shop_settings`. `M:665`, `M:673` and `M:684` then alias `public.shop_shipping_quotes s` and use `s.cart_id`, `s.method` and so on. PL/pgSQL builds a record-field reference for `s.<x>`, and with the default `variable_conflict = error` the parser rejects the qualified column as ambiguous. Every live checkout would raise this error. Flag-off checkouts are unaffected, because that statement is only planned when it runs.
Fix: rename the alias (`from public.shop_shipping_quotes sq where sq.cart_id = ...`) in all three queries.
Same class of bug, already applied: `M:695` (copied from `20270209000300:277`) is `select o into v_selopt from jsonb_array_elements(...) o where o->>'method'`, and `o` is also the `public.shop_checkouts` loop variable (`M:497`). The cached choice path (`shipping_method_choice` on, live off) should fail the same way. Rename it to `opt` in this migration. L95.sql says it was never executed, so this has never been tested.

**B2. With the live path on, the method and the expected price are optional, so the customer can be charged a shipping price they never confirmed.**
`src/lib/site/shop/checkout.ts:118-123` sends `p_shipment_method` and `p_expected_shipping_cents` only when `input.shipment` exists. With `v_method` null, `M:668` picks rank 1 of the newest unexpired batch. That batch may be a newer country-only batch or one from another tab. `M:741` then skips the price comparison, because the expected price is null.
Fix: under `v_live`, raise `shipping_method_invalid` when `v_method is null`, and raise `shipping_price_changed` when `p_expected_shipping_cents is null`.

**B3. `pod_order_method_shipping` (live branch, `M:869-881`) ignores the provider, the country and cancellations.**
It returns the stored option for any `p_provider`/`p_country`. `pod_send_claim` (`20270209000400:293-297`) derives the provider from the current verified link. If the link has been re-pointed or retired and replaced, a Gelato `shipmentMethodUid` is sent to another provider or product. The branch also returns cents even when every line is cancelled (the cached branch returns null when `v_variants = 0`).
Fix: `join public.shop_shipping_quotes q on q.id = o.shipment_live_quote_id` and require `q.provider = p_provider`, `q.country_code = p_country`, `q.currency = p_currency`. Keep the `v_variants = 0 -> null` check before the live branch.

## Important

**I1. There is no purge or retention policy for `shop_shipping_quotes`, and the table is append-only and unbounded.**
Every quote call inserts up to 3 rows (`M:456`), with no dedupe. `cart_id` has no foreign key (`M:59`), so cart purge (`20270104000100:208`) and cart claim (`20270212000300:113,208`) leave orphan rows. Those rows hold `postal_norm` + `cart_id` + timestamps, which is pseudonymous personal data. Referenced rows cannot be deleted (FK `on delete restrict`, `M:98,104`) or changed (immutability trigger, `M:90-95`), so account erasure cannot clear them.
Fix, in a new migration: a service-only `shop_shipping_quotes_purge(p_older_than)` that deletes rows past `expires_at + 24h` that no checkout or order references, wired into the existing purge job. Also either store `postal_hash = sha256(cart_id || postal_norm)` instead of the clear postal code, or document the retention decision (the order already keeps the full address).

**I2. A country-only snapshot matches any postal code.**
`M:667`: `s.postal_norm is null or s.postal_norm = v_postal`. A quote made without a postcode is accepted for a different-cost destination, for example the PT islands.
Fix: when `v_postal` is not null, prefer an exact match (`order by (sq.postal_norm is null), sq.created_at desc`). Better: require a postal snapshot unless the market is confirmed to be postcode-insensitive. This is a product-owner decision.

**I3. A replay ignores the expected price, so an idempotency key reused after a re-quote returns the old amount.**
`M:620-628` returns the prior checkout before the `shipping_price_changed` check (`M:741`). `request_hash` (`M:614-618`) holds only the method, so an old key reused after a re-quote at a different price silently replays the old total.
Fix: under `v_live`, add `'expected', p_expected_shipping_cents` (or the snapshot `batch_id`) to `v_req`, or have the UI mint a new key per confirmation and document it.

**I4. The flags can drift apart.**
`market_shipping_choice_set` (`20270209000100:194-232`) can turn `shipping_method_choice` off, or `shipping_mode` can change, while `shipping_live_quote` stays true. Re-enabling choice later silently re-enables live quoting.
Fix: in a new migration, have `market_shipping_choice_set(false)` also clear `shipping_live_quote`, and add `check (not shipping_live_quote or shipping_method_choice)` once the setter is updated.

**I5. Drift is meaningless for live orders.**
`pod_send_claim` stores `shipment_quoted_cents = shipment_charged_cents` (both from the snapshot), so `shipment_drift_cents` is always 0 (`20270209000400:386-387`). It hides real Gelato price changes between the 15-minute quote and the send.
Fix: for live orders, set quoted from the provider's order-create response, or leave drift null. Owner: `financial-auditor`.

**I6. The checkout insert guard does not validate the live snapshot.**
`shop_checkouts_guard` (`20270212000200:590-653`) checks only `method in options`. Add an INSERT check that `shipping_live_quote_id` belongs to `new.cart_id`, has the same currency, method and `shipping_cents`, and has `expires_at > now()`. Also require it to be non-null when the market has live quoting on and to be null otherwise. The update path freezes the column already (the `to_jsonb` comparison), which is correct.

**I7. `shipping_quote_ids` changes meaning.**
On the live path `M:689` stores a `shop_shipping_quotes.id` in `shipping_quote_ids`, whose meaning is `pod_cost_quotes` ids (`20270209000100:8`). Store null (`case when v_choice and not v_live then v_qids end`), because `shipping_live_quote_id` already traces the snapshot.

## Minor

- M1. `shop_live_quote_context` locks the cart `FOR UPDATE` through `shop_cart_load` for a read-only call (`M:333`). This is acceptable, but it serialises quotes with cart edits.
- M2. `cart_hash` (`M:114-123`) leaves out `product_uid`. Re-linking a variant between the quote and begin keeps the snapshot valid. Consider hashing `product_uid`, or storing the lines JSON on the batch.
- M3. The quantity limit `c_max_quantity = 10` is hardcoded (`M:162`), which matches `shop_quote_calc`. `p_region` is unused in `shop_live_lines_calc`.
- M4. The margin check on the live path (`shop_live_option_ok`, `M:264-322`) is cart-level and has no FX buffer (`market_fx_convert_cents(..., 0, true)`), unlike the per-variant economics. Owner: `financial-auditor`.
- M5. `src/lib/shared/supabase/database.types.ts` has no new table, columns or RPCs yet. That is expected until `npm run db:types` runs after a local apply. `ServiceRpc` names (`service.server.ts:77-78`) and argument names (`shipping-quote.ts:194-197,255-271`) match the SQL parameters. The zod schemas match the SQL output keys.

## Verified OK

- **Signatures:** `shop_checkout_begin` keeps 10 arguments with the same names and defaults (`M:478-489`). `CREATE OR REPLACE` keeps the existing ACL, including the revoke from `service_role` in `20270212000300:249`. `shop_checkout_begin_account` calls it by position, unchanged. `orders_shipping_snapshot`, `orders_shipping_guard` and `pod_order_method_shipping` keep their signatures. Security definer and `search_path` match the sibling functions.
- **Grants (`M:912-923`):** helpers are revoked from all roles. Context and record are granted to `service_role` only. `market_shipping_live_set` follows `market_shipping_choice_set`.
- **Flag off:** `v_live` is false, so the code takes `shop_quote_calc`. `request_hash`, options, `qids` and the insert are the same as `20270209000300`, except for an extra null `shipping_live_quote_id`. The diff is purely additive.
- **Option limit 2 to 3:** the constraints are a superset, so existing rows stay valid (`M:97-107`). It is one `ALTER` per table.
- **Snapshot table:** RLS is enabled with no policy and all privileges are revoked (`M:82-83`). It has `unique (batch_id, method)` and `unique (batch_id, rank)`. Update and truncate are blocked. Delete is left open for a future purge.
- **Stale cart:** `cart_changed` is raised on a hash mismatch while the cart is locked (`M:395`). Begin recomputes the hash and requires an unexpired snapshot (`M:662-680`).
- **Orders:** the snapshot id is copied (`M:827`) and frozen (`M:842`). The ERP override is limited to stored options through `pod_order_method_shipping`.
- **Concurrency:** begin and record both take the cart row lock (`shop_cart_load ... for update`, `20270212000100:74-80`) plus the idempotency advisory lock. A double click with the same key replays. Two tabs expire each other's open checkout, which is the existing rule.
- **Expired snapshot:** begin raises `shipping_quote_stale` before the reuse loop. After a re-quote at the same price and method, the open checkout is reused. At a different price, it is expired and a new one is created.

## SQL assertion checklist (LOCAL database only, inside `begin; ... rollback;`)

1. The migration applies cleanly, and `select count(*) from markets where shipping_live_quote` = 0.
2. `has_function_privilege('anon'|'authenticated', 'shop_live_quote_record(bytea,text,text,text,text,text,jsonb)', 'execute')` = false, and for `service_role` = true. `has_table_privilege('service_role','shop_shipping_quotes','select')` = false. `has_function_privilege('service_role','shop_checkout_begin(bytea,int,text,jsonb,jsonb,uuid,boolean,bytea,text,bigint)','execute')` is still false.
3. With both flags off: run `shop_checkout_begin_account` with fixed inputs before and after the migration, and compare `request_hash`, `shipping_cents`, `total_cents`, `shipping_options`, `shipping_quote_ids`. They must be identical, and `shipping_live_quote_id` must be null.
4. With choice on and live off: begin with a method succeeds. This catches the `o` ambiguity in B1.
5. With both on: record a quote, then begin with a method succeeds. This catches the `s` ambiguity in B1. Then check that `shop_checkouts.shipping_live_quote_id` = the chosen row and `shipping_cents` = `snapshot.shipping_cents`.
6. `update shop_shipping_quotes set shipping_cents = 1` raises `shipping_quote_immutable`, and `truncate` raises the same.
7. Change the cart (add an item), then call `shop_live_quote_record` with the old hash: expect `cart_changed`. Call begin: expect `shipping_quote_stale`.
8. `set` the snapshot `expires_at` in a fixture (insert with a past `created_at`/`expires_at`), then begin: expect `shipping_quote_stale`. A method that is not in the batch: expect `shipping_method_unavailable`. Wrong expected cents: expect `shipping_price_changed`.
9. Snapshot from another cart, another country or another postcode: expect `shipping_quote_stale`.
10. With all options below the margin floor, record returns `{"status":"unavailable"}` and inserts 0 rows.
11. Insert the order from the paid checkout: `orders.shipment_live_quote_id` = the checkout's id. `update orders set shipment_live_quote_id = null` raises `order_shipping_immutable`.
12. `pod_send_claim` on a live order returns the stored method. `pod_shipping_method_override` to a method outside `shipment_options` raises `shipping_method_unavailable`. After B3, a mismatched provider returns blocked.
13. `select count(*) from shop_checkouts where shipping_options is not null and jsonb_array_length(shipping_options) > 3` = 0, and the same for `orders.shipment_options`.
14. Two sessions: session A holds `shop_live_quote_record` (begin, call, no commit). Session B's `shop_cart_add` waits for it. After commit, B's change makes begin raise `shipping_quote_stale`.
15. Run `npm run check:consistency` and `npm run db:types`, then typecheck.

## Rollback

The migration is additive, but rolling back needs a new migration that restores the `20270209000300`/`0400` function bodies, drops the two FK columns, drops `shop_shipping_quotes` (blocked by referencing rows) and restores the 2-option limits. That last step fails if any row has 3 options. The safe operational rollback is `market_shipping_live_set(false)`, which needs the market out of pilot/open.
