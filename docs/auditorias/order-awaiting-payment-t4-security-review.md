# Security review: order before payment T4/T5 SQL (settle, close, scrub)

Scope: `20270223000400_order_awaiting_payment_settle.sql`, `20270223000500_order_awaiting_payment_close.sql`, `20270223000600_order_awaiting_payment_scrub.sql`, `supabase/tests/L108-L110.sql`, against `docs/design/order-awaiting-payment-step2.md` §3.4-§3.7, §5, §12. Static review only: no db reset and no SQL was run.

**Verdict: approve with changes.** No High or Critical findings. Fix M1 before the flag is turned on in production. L1 needs an owner or design decision.

## Findings

### M1. Account erasure does not scrub unpaid orders or their checkouts (Medium, RGPD)
Evidence: design §5 says "Erasure by account: also scrub unpaid orders found via `checkout_id`". `customer_account_erase` (`20270202000800:7,12,16`) still says it does not touch `orders`/`shop_checkouts`, and no `20270223*` migration changes it. Unpaid orders have `customer_id null`, so the erasure that works per customer never reaches them. Their `delivery_address` and the checkout PII stay for up to 90 days after an erasure request.
Fix: in a new migration, extend the erasure so that for `c.account_id = v_account` it nulls `orders.delivery_address/notes` on unpaid orders, then redacts the checkout through the same `app.checkout_scrub` path. Paid, `review` and open-exception checkouts stay excluded.
Regression test: erase an account with one `expired` order and one `awaiting_payment` order. Assert both are redacted, and assert that a `review` checkout keeps its PII.

### L1. `shop_checkout_review_list` returns buyer name and email to `orders.view_awaiting` (Low, decision)
Evidence: `20270223000500:125` gates on `has_action('orders.view_awaiting') or has_action('orders.resolve_awaiting')` and returns `customer_name`/`customer_email` (`:132`). The brief expected `orders.resolve_awaiting` only. Neither action is auto-granted (`20270223000200:631-632`). `view_awaiting` already reads `delivery_address` through orders RLS (`:637`), so the extra exposure is small.
Fix: either gate on `orders.resolve_awaiting` only, or write in design §3.4.6/§6 that view_awaiting includes the buyer's contact details.
Regression test: a role with only `orders.view_awaiting` gets the documented result, either rows or `forbidden`.

### L2. Checkout PII stays readable by anyone with `shop.view` (Low, pre-existing)
Evidence: `20270102000100_shop_tables.sql:515-516` (`read shop checkouts` with `has_action('shop.view')`). Through PostgREST, staff without `orders.view_awaiting` can read the email, phone and `ship_to` of awaiting, expired and failed checkouts. This works around the intent of the new orders RLS gate (`20270223000200:636-637`).
Fix: in a new migration, change the policy to `has_action('shop.view') and (state in ('paid','review') or has_action('orders.view_awaiting'))`, or record that `shop.view` is a PII-level permission.
Regression test: a role with `shop.view` only cannot select an `expired` checkout row.

### L3. Test gaps for the redaction bypass (Low)
Evidence: L110 covers the GUC-on cases as superuser (`:233-243`, with `locale` used as the tamper column). It has no case that runs as `authenticated` and no case that changes an amount.
Add tests:
- With `set local role authenticated`, `set_config('app.checkout_scrub','1',true)` followed by an UPDATE on `shop_checkouts` fails with a privilege error.
- Under the GUC, a placeholder update that also changes `total_cents` or `lines` raises `checkout_immutable`.
- `anon` cannot execute `shop_orders_unpaid_scrub`, `shop_checkout_expire_checked`, `shop_checkout_review_resolve` or `shop_checkout_review_list`, and `authenticated` cannot execute `shop_checkout_expire_checked`.

### Info
- The redaction branch accepts any non-null `scrubbed_at` value (`20270223000600:89`). Only the definer sweep reaches it. Optionally force `new.scrubbed_at := now()`.
- `orders_unpaid_terminal_guard` (`20270223000500:178`) is SECURITY INVOKER with no `search_path`. It only raises and is revoked from everyone, so it is fine.
- A late payment on an already scrubbed checkout is practically impossible: the Stripe session is at most 24 h old and delayed methods are off. If one happened, settle would take the late (review) path and never build an order from placeholder data.

## Verified OK
- **The scrub GUC cannot be abused.** Table privileges on `shop_checkouts` are revoked from `public, anon, authenticated, service_role`, and only SELECT is granted (`20270102000100:518-520`). Only SECURITY DEFINER functions owned by the owner can UPDATE the table. Every `set_config` in the migrations uses a constant name (grep). PostgREST exposes no `pg_catalog.set_config`, and no RPC sets a GUC name chosen by the caller. Even with the GUC set, the branch only allows the exact placeholders on an `expired`/`failed`, `paid_at is null`, not-yet-scrubbed row. All other columns, including amounts, lines and currency, are compared through `to_jsonb(new) - frozen - pii`, and state, paid_at, order_id, cart_id and account_id are checked separately (`20270223000600:89-101`). Outside the branch, `scrubbed_at` cannot change (`:105-107`). The GUC is transaction-local, and the sweep resets it to `'0'` (`:160,165`).
- **The guard recreate is faithful.** A mechanical diff against `20270216000100:762+` shows only lines 87-105 added (the redaction branch and the `scrubbed_at` freeze). INSERT validation, frozen columns, the transition list and the session check are byte-identical. `create or replace` keeps the earlier revoke (`20270102000100:527`).
- **search_path and ACLs.** Every new SECURITY DEFINER function pins `search_path = public, pg_temp`. Grants:
  - service_role only: `shop_checkouts_expire_candidates`, `shop_checkout_expire_checked`, `shop_orders_unpaid_scrub` and `shop_checkout_settle` (`400:319-320`).
  - Revoked from everyone: `shop_order_unpaid_close`, `shop_checkout_order_payload` (`300:25`) and `shop_checkout_expire_one` (`20270105000100:403`).
  - Granted to `authenticated` but gated by `has_action` at the start of the function: `review_resolve` and `review_list`.
- **RLS.** `orders` hides unpaid rows unless the user has `orders.view_awaiting` (`200:636-637`). The `order_items` policy goes through orders RLS (`:638-640`). Customers have no direct table access.
- **Settle.** Settle is callable only by service_role and is invoked only from the verified gateway event path (`20270107000100:155`). Amount and currency are compared to `c.total_cents`/`c.currency`, and the payments recorded use the server values (`400:98-103,232-237`). Exception details carry ids and amounts only, with no buyer PII. `sqlerrm` is reduced to an identifier (`:292`).
