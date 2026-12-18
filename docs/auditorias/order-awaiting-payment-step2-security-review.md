# Security review: order before payment, steps 2-3 + UI plan

Scope: `docs/design/order-awaiting-payment-step2.md`, `docs/design/order-awaiting-payment-ui.md`, `docs/espacos/shop-order-before-payment.md`. Design-only review against current SQL/TS. No code changed.

**Verdict: approve with changes.** H1 and H2 must land in the design before step 4 (UI/readers); M1-M3 before the flag is on in production.

## Findings

### H1. Paying, resuming or viewing an unpaid order by `public_code` alone (High)
Evidence: UI plan `order-awaiting-payment-ui.md:22` (return page "reads the order by `public_code` (query param)"), `:24` and `:54` (open question), step 2 `:147` (O6). Code entropy is about 39.6 bits (`20270220000100_order_public_code.sql:2,30-35`): fine against online guessing with rate limits, but the code is a reference that is not secret. It appears in emails, URLs, the Referer header, logs, Stripe redirect URLs and support chats. Showing lines, total, address or a "Pagar agora" CTA based on the code alone is an IDOR. It also tells an attacker that an awaiting order exists and lets them start Stripe sessions on someone else's order.
Fix (recommendation): **require a login. Email proof alone is not enough to pay.** Checkouts already require an account (`20270212000200_checkout_requires_account.sql:7-11,40-47`), so every awaiting order has `shop_checkouts.account_id`.
- Pay, resume, "pay again" and the awaiting page: allow only through a session-bound RPC (`p_token_hash`) where `c.account_id = customer_session_account(...)`. Do not use the legacy email fallback for awaiting orders.
- Return page: resolve the state from the session plus the checkout id (Stripe `{CHECKOUT_SESSION_ID}` or the server-side checkout). Do not put `public_code` in `success_url`. Without a matching session, show a generic "inicie sessão para ver a encomenda".
- Tracking (`shop_tracking_order`, email plus emailed code): it may show the status label only. The pay CTA links to login, and the page shows no lines, address or total.
- Return `not_found` the same way for "does not exist" and "not yours". Do not add a new unauthenticated lookup endpoint. Any new lookup gets the same rate limit as the existing tracking request.
- The "pay again" email link goes to the login-gated account order page and carries no token.

### H2. The new awaiting-order readers are not specified (High)
Evidence: step 2 `:13` says step 4 readers "use `orders.checkout_id`". The current readers are protected because they join `c.order_id = o.id` and filter `status <> 'awaiting_payment'` (`20270223000100_order_awaiting_payment.sql:63-65,111-113,305`). Unpaid end states become `cancelled` (step 2 `:14`). Those orders pass `<> 'awaiting_payment'` and stay hidden only because `c.order_id` is null. 3.4 step 4 (late payment, `:59`) does not say whether `order_id` is set on the `review` checkout. If it is, the cancelled unpaid order appears in the account, cancel and reorder flows.
Fix: specify the new reader now. It is a `security definer` function with `set search_path = public, pg_temp`, `revoke all ... from public, anon, authenticated`, `grant execute ... to service_role`, joined by `o.checkout_id = c.id and c.account_id = v_account`, and it returns only the fields the UI needs. State in 3.4.4 whether `c.order_id` is set on late payment. Add a test: an unpaid order that was cancelled or is in `review` never appears in `customer_orders_list`, `customer_order_get`, reorder, cancel, invoices, receipt or support.

### M1. The new "awaiting payment" permission is a UI gate only (Medium)
Evidence: `read orders` RLS is `has_action('orders.view')` (`20261005000800_orders.sql:862-865`), so anyone with `orders.view` can query awaiting rows (`delivery_address`, lines) through PostgREST. The customer email sits in `shop_checkouts` under `shop.view` (`20270102000100_shop_tables.sql:515`).
Fix: add an `Action.Orders.*` entry (for example `orders.awaiting.view`) in `src/lib/shared/auth/actions.ts` and in SQL. Do not assign it to any role automatically. Serve the list through a `security definer` RPC gated by `has_action`. Either extend the `orders`/`order_items` RLS with `status <> 'awaiting_payment' or has_action('orders.awaiting.view')` or write down that `orders.view` already sees this PII. The resolve action for `review` (O4) gets its own permission that is also not auto-granted.

### M2. PII retention for abandoned checkouts and unpaid orders (Medium, RGPD)
Evidence: step 2 `:47` adds a new copy of the address in `orders.delivery_address`. `shop_checkouts` are never deleted (`20270202002800_shop_analytics.sql:13`), and O3 is still open (`:144`). F8 (no customer row until settle, `:47,56`) is correct and reduces the data held.
Fix: before the flag goes on, define a purge job on the existing `shop.purge` job, service_role only. After N days (proposal: 30) of `cancelled` with `payment_expired`/`payment_failed` and `number is null`, it sets the order's `delivery_address` to null or redacts it. Orders in `review` are excluded until they are resolved. Write the period in the privacy notice. Erasure (`20270202000800:80`, step 2 `:67`) must also scrub unpaid orders.

### M3. Stripe metadata and the IDs it carries (Medium)
Evidence: `shop-order-before-payment.md:18,65` puts the "order id in metadata". Today Stripe gets only the checkout reference (`stripe-gateway.test.ts:115-117`) plus `customer_email` (`:123`). Settle finds the order through `orders.checkout_id` (step 2 `:53`), so Stripe does not need the order id.
Fix: keep the metadata as `reference_kind` + `reference_id` (checkout uuid) only. Add no `public_code`, name, address or order number. Remove the "order id in metadata" line from the doc, or limit it to the order uuid for support lookups.

### L1. Sweep function hardening (Low)
Evidence: step 2 `:71`. Tick authentication is sound: POST only, secret of at least 32 characters, constant-time compare, fails closed (`src/lib/shared/jobs/tick.ts:43-54`), and the secret is kept separate from the Gelato and Stripe secrets (`src/lib/erp/pod/webhook/verifier.ts:27-31`).
Fix: `shop_awaiting_orders_expire` follows the `shop_checkouts_expire_due` pattern: `security definer`, `search_path` pinned, revoked from `public, anon, authenticated` and granted to service_role only. It rejects `p_limit` outside 1..500 and `p_grace < interval '0'` (`checkout_sweep_invalid`, as tested in `supabase/tests/L31.sql:109-118`). The trigger function `shop_order_cancel_unpaid` is revoked from everyone. Note: §0 is wrong that "no sweep exists". `shop_checkouts_expire_due` already runs hourly (`20270105000100_shop_checkout.sql:19,379`), and its updates fire the new trigger. Reuse it, or lower its period, instead of adding a second sweep.

### L2. Write protection for the flag (Low)
Evidence: settings writes are gated by `has_action('shop.manage')` (e.g. `20270121000100_shop_cap_pause.sql:39`), and table writes are revoked (`20270102000100_shop_tables.sql:518`).
Fix: keep that pattern (whitelist key plus `shop.manage`, optimistic `version`). Record every toggle with the actor and time. Ignore any flag value that comes from the client. `begin` reads the flag from the row it locks (as designed, `:24`).

### Verified OK
- Server recomputes amounts. Begin builds the order from the recomputed `v_lines`/`v_shipping` and asserts `agreed_cents = subtotal + shipping` (`:44`). Settle re-checks totals (`:56`). The UI plan only displays client prices (`ui.md:21,42`). There is no tax charge (VAT deferred).
- Gates on ERP writes go through `order_lock` (`:64-66`). Awaiting orders cannot be cancelled or edited from the ERP.
- The step 1 customer readers already exclude `awaiting_payment`, and the `security definer` functions pin `search_path` (`20270223000100_order_awaiting_payment.sql`).

## Minimal changes to the design
1. Add an "Access" subsection: login plus account match for pay, resume and view. Tracking shows status only. There is no code-only endpoint, and `success_url` does not contain the code (H1).
2. Specify the step 4 reader functions and the `c.order_id` rule on late payment (H2).
3. Add a non-auto-granted action and an RPC or RLS gate for the awaiting list, and the permission for resolving `review` (M1).
4. Add a retention purge task to T3/T6 (M2). Keep Stripe metadata to IDs only (M3).
5. Fix §0 and reuse `shop_checkouts_expire_due` (L1).
