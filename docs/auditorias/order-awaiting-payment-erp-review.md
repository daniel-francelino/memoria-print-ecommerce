# Order awaiting payment: ERP side review

Verdict: **APPROVE** (no blocking finding). Read-only review; SQL not executed (L112 not run, no db reset).

## Verified (evidence)
- RPC `shop_awaiting_orders_list` (`supabase/migrations/20270223000900_order_awaiting_payment_list.sql`): SECURITY DEFINER, `search_path = public, pg_temp` (l.6); `has_action('orders.view_awaiting')` checked first (l.11); buyer name/email only when `orders.resolve_awaiting` (l.8, 20-21); only `order_status_unpaid(o.status)` rows (l.26), so paid never listed; limit 1..200, offset >= 0, status validated, search <= 80 chars (l.14-16); ILIKE search escapes `\ % _` and is parameter-bound (l.28), no injection. ACL `revoke from public, anon` + grant `authenticated` (l.32-33) matches `shop_checkout_review_list/resolve` (close.sql l.116-117, 144-145). Return types match the columns (bigint, text, timestamptz).
- Gates: actions are seeded `false` default and not granted to roles (foundation.sql l.631-632). Nav item gated by `ViewAwaiting` (`src/components/shared/admin/nav-config.ts:148`), route `beforeLoad` gate (`awaiting.tsx`), `listAwaitingOrders` and `resolveAwaitingReview` re-check via `requireActionServer` (`awaiting.functions.ts:19,92`), RPCs re-check with has_action. `canResolve` for the UI comes from the server, not the client.
- Buyer PII: the RPC returns it for resolve holders but `listAwaitingOrders` does not map it (l.35-45); the table shows no buyer column.
- Unpaid detail: `$orderId.tsx` returns `OrderUnpaidView` before any mutating UI; the view renders only header, alert, indicators, `OrderLines` (edit/work flags forced off for unpaid, `order-lines.tsx:74,79`) and `HistoryPanel`. Orders RLS hides unpaid rows without `view_awaiting` (foundation.sql l.637); ERP write RPCs raise `order_awaiting_payment`.
- `/admin/orders` list unchanged for paid: default tab excludes unpaid statuses (`orders.functions.ts:139`); the nav entry for the list excludes the awaiting path.
- Query keys: resolve invalidates `AwaitingReviews` and `AwaitingOrders` (review panel). Tabs use enum constants; copy is in pt-BR.
- `routeTree.gen.ts`: the awaiting route was already in HEAD; the working diff only appends a `Register` module declaration (10 lines).

## Findings
| # | Sev | Finding | Evidence | Fix |
|---|---|---|---|---|
| 1 | Low | `routeTree.gen.ts` diff is unrelated generator churn (Register block); not the new route. | `git diff src/routeTree.gen.ts` | Confirm it is tool output (consistent with `router.tsx`/`start.ts`) or revert it; do not hand-edit. |
| 2 | Low | Unpaid detail loader still calls `getReceivable` and `listAssignees`, and runs the chat-unread hook for unpaid orders (wasted calls; may return errors). | `$orderId.tsx` loader, l.~58-62 | Skip them when the status is unpaid, or leave as is (harmless). |
| 3 | Low | RPC returns buyer PII that the server function never uses (dead data crossing the DB boundary). | `awaiting.functions.ts:22-45` | Fine for now; map it only when a buyer column is added. |
| 4 | Low | Resolve does not invalidate the order detail or other order list queries. | review panel `onSubmit` | Also invalidate the order detail/list keys (status becomes failed). |
| 5 | Info | Page beyond the last returns `total = 0` (count over empty set). | RPC l.22 | Accept, or clamp the page client-side. |
| 6 | Info | Accessibility/360 px not verified in a browser (static read only); tabs/table/dialog use shared components (`ListToolbar`, `DataTable`, `ReasonDialog`). | n/a | Manual check at 360 px, with focus return from the dialog. |

## Not done
L112 and the unit tests were not run; do not claim them as passed until executed on an isolated DB.
