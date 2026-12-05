# Customer area P5a: custom orders list, security and integrity review

Scope: uncommitted P5a (CAP-13, link only). Read-only review; nothing was run against a database. Evidence is from source.
Files: `supabase/migrations/20270202001500_customer_custom_orders.sql` (M), `src/lib/site/shop/account/account-custom-orders{-types,,.functions}.ts` and `.test.ts`, `custom-orders-section.tsx`, `orders-list.tsx`, `shop-texts.ts` (`customOrders`), `ServiceRpc` and `QueryKey` diffs.

## Verdict

**No blocking findings. Approve to apply**, with F1 and F2 recommended before apply (the migration is not applied yet, so editing it is allowed).

## Findings (ranked)

### F1 (medium, non-blocking) `awaitingApproval` is true on orders where approval is impossible
`..._custom_orders.sql:40-42` checks only `stage = 'approval' and approved_at is null`. The portal allows approval only while `orders.status in ('confirmed','in_progress','ready')` (`20261012000700_order_art.sql:299, 355`), and its `pending` also requires an art version in state `awaiting` (`:296-298`). A cancelled, completed or delivering order with a leftover approval line shows "Aguarda a sua aprovação" with no way to act. No leak, but a wrong promise. Fix: add `o.status in ('confirmed','in_progress','ready')` and the `order_art_versions.state = 'awaiting'` exists, to mirror the portal.

### F2 (low, non-blocking) UI copy says the link was e-mailed
`shop-texts.ts:1028` ("o link que lhe enviámos por e-mail"). `hasPortalLink` only proves an active link exists. Links are also auto-created by quotes and art (`20261012000600:125`, `20261012000700:216,247`), and staff may not have sent them. Also the 6-character portal password is not mentioned, so the buyer may not know what the gate asks for. Suggest neutral copy ("Pedimos-lhe que use o link da nossa equipa...") plus a password hint. The support link correctly carries only the order number (`support-link.tsx:9-11`) and is shown only when `hasPortalLink` is false (`custom-orders-section.tsx:35`).

### F3 (low, non-blocking, accepted risk R1) linkage by e-mail only
`..._custom_orders.sql:50-57`. See the residual-risk statement. Same trust level as the existing tracking list (`customer_orders_list`, `20270202000500:53-54`) and architecture 2.2.

### F4 (info) Archived or anonymised customers hide their orders
`c.status = 'active'` (`:52`). `customer_pii_anonymise_due` sets `email = null` and `status = 'archived'` (`20270202000800:98-101`), so those orders disappear. That is the safe direction. Side effect: a staff-archived customer with an open order is not listed. Acceptable; mention to the owner.

### F5 (info) Retention and e-mail change
- Account erase deletes the account only; orders, customers and checkouts stay (`20270202000800:7, 46`). If the same e-mail signs up again, the same custom orders reappear. This is consistent with the retention decision (section 7.2) and with the paid-orders list.
- After an e-mail change, orders follow the new e-mail. ERP customers rarely carry the new address, so the custom list will usually become empty. Existing change-e-mail copy covers orders; confirm it also covers custom orders. No security impact: the new e-mail was verified by code.

## Checked and OK (evidence)

| Check | Result |
|---|---|
| Account identity | Only `p_token_hash`; `customer_session_account` requires an active, unrevoked, unexpired session and an active account (`:18`; `20270202000500:11-19`). No account id or e-mail comes from the app (`account-custom-orders.ts:31-33`). Signed-out answers `none`, which the app turns into a generic failure (`:35`). |
| E-mail verified | Account e-mails are created only by e-mail code, Google verified e-mail or change-e-mail code (`20270202000200:106`, change flow in docs 2.1). `customer_accounts_email_check` forces `lower(btrim(...))` (`20270202000100:21-22`); `customers.email` forces `btrim` and `email_norm = lower(email)` (`20261005000600:25-31`). Case and whitespace cannot differ. |
| Duplicate or reused customer e-mail | `customers.email` is not unique, so several active customers with the same e-mail all match. They share one mailbox owner, so this is intended; no cross-owner path. |
| Merges | No customer merge exists (`find_customer_matches` "never merges", `:119`). `site_convert_custom_request` matches by e-mail or phone (`20261010000300:763-769`); a phone match yields a customer with the other e-mail, which the account of the request e-mail would not see. |
| Not draft, custom, no checkout | `:53-57`. Custom = live custom line or `site_custom_requests.order_id` (column exists, `20270127000100:29`). `shop_checkouts.order_id` is unique (`20270102000100:277`), so no order shows in both lists. |
| Returned fields | Only `number`, `status`, `createdAt`, `dueDate`, `awaitingApproval`, `hasPortalLink` (`:30-36`). Token, password, grants, money, lines, address, notes, costs and staff names are never selected. Zod `.strict()` on items (`-types.ts:22`) plus a test that rejects `token`/`password` (`.test.ts:62-68`). The union object for the answer is non-strict, harmless. |
| `hasPortalLink` | Mirrors `order_portal_find` (active, not expired, 30 day window after completion or cancellation) (`:43-49` vs `20261012001300:67-76`). Returns a boolean only; the grant/password gate stays on `/o/<token>`. |
| Function hardening | `security definer`, `set search_path = public, pg_temp`, `stable`, revoke from public/anon/authenticated, grant to `service_role` only (`:14-15, 65-66`). Read-only, so no writes to the staff approval queue. |
| Approval queue (CA-6) | No insert, update or notification touched. The `order.approval_pending` counter reads ERP tables independently and is unaffected. |
| Limit and order | `limit 50` with `order by created_at desc, id desc` in the subquery, and `jsonb_agg ... order by` repeats it (`:36, 58-59`). Indexes: `customers_email_idx`, `orders_customer_idx`, `shop_checkouts_order_uniq`. No pagination, so the 51st order is hidden (acceptable for P5a, say so in docs). |
| Transport | `markNoStore()` first, `isSameOrigin()` check, IP hash required (fail closed), 120 reads per IP per hour (`.functions.ts:26-31`; `account-custom-orders.ts:26-29`). Logs carry only a reason code (`.functions.ts:21`). No PII in logs. Client query uses `gcTime: 0`, no retry. |
| Rate limit gap | Per IP only, no per-account limit; the read has no secret to guess, so acceptable. |

## Residual risk for the owner (R1, staff e-mail typo exposure)

The list trusts the e-mail typed on the ERP customer record. If staff mistype or choose the wrong e-mail (for example another person's real address), the owner of that mailbox, once signed in with a verified code, will see that order's number, status, created and due dates, whether art awaits approval, and whether a team link exists. They will not see the link, the password, names, items, prices or address, and cannot approve anything without the portal link and its password. The same applies to an anonymous site request that used someone else's e-mail and was converted by staff. Mitigation (optional): staff check the customer e-mail when creating custom orders; the portal password gate remains the real control. The owner should accept this explicitly.

## After-apply test checklist (isolated or test database)

1. Apply the migration; confirm `\df+` shows `security definer`, `search_path`, and that `anon` and `authenticated` get permission denied calling the RPC; `service_role` succeeds.
2. Account A (e-mail `a@x`) with an ERP customer `A@x` (mixed case) and a custom order: listed. A second active customer with the same e-mail also lists its orders.
3. Account B with a different e-mail: empty list. Order of customer with a typo e-mail: only visible to the typo mailbox.
4. Excluded: draft order, authorial-only order without a site request, order with a `shop_checkouts` row, archived customer, customer with null e-mail, customer with e-mail only differing by `+tag`.
5. Order created from a site request with only authorial lines: listed (via `order_id`).
6. `awaitingApproval`: true only with a live line in approval without `approved_at`; false after approval; (after F1) false on cancelled, completed and delivering orders.
7. `hasPortalLink`: true with an active link; false when revoked, expired, or 30 days after completed or cancelled (boundary at exactly 30 days); false with no link.
8. 55 orders: only the newest 50, newest first; ties are ordered by id.
9. Payload inspection: JSON keys equal exactly the six fields; no `token`, `password`, `id`.
10. Session cases: revoked, idle-expired and unknown token hash answer `none`; the UI shows the generic error and sends no detail.
11. HTTP: cross-origin POST rejected; response has no-store headers; 121st call within an hour is refused; server log has only `account_custom_orders_*` codes.
12. Erase the account: orders and customers remain; sign up again with the same e-mail and the list returns. Change e-mail to a new one: the old orders are no longer listed.
13. Approval queue: the staff counter and `order.approval_pending` notifications are identical before and after calls (no rows changed).
14. UI: the section shows only with items; the empty-orders state shows the hint; the support link opens a mailto with the order number only; no portal URL is rendered anywhere.
