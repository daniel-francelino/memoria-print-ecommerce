# Order before payment: steps 2 and 3 design (rev 3)

Scope: items 2 and 3 of `docs/espacos/shop-order-before-payment.md`, behind a flag, plus the amendment of step 1 (uncommitted, unpushed: amend in place). Builds on `order-awaiting-payment-step1.md`; resolves F1-F8 of `docs/auditorias/order-awaiting-payment-integrity.md`; folds in the four `order-awaiting-payment-step2-*-review.md` and the owner decisions of `docs/espacos/shop-pending-decisions.md` (R4 manual review + refund proposed; lifetime 24 h; retention 90 days; `expired`/`failed` are new order statuses). Critical zone. Planning only. Paths under `supabase/migrations/`.

Latest definitions (verified): `shop_checkout_begin` = `20270219000100` (10 args); `shop_checkout_settle` = `20270111000100:86`; `shop_order_create` = `20270101000100:819`; `orders_prepaid_guard` = `20270101000100:28`; `shop_checkout_expire_one` = `20270105000100:65`; `shop_checkouts_expire_due` = `20270105000100:379`; `order_lock` = `20261005000800:165`; `order_lock_for_lines` = `20261015000100:18`; `orders_shipping_snapshot` = `20270216000100:1209`; `order_customer_stage` = `20270222000100:12`.

## 0. Expiry and scheduler: verified truth

- A sweep exists: `shop_checkouts_expire_due(p_limit)` expires `created`/`awaiting_payment` checkouts past `expires_at` with no `processing` session (`skip locked`), as step `checkouts_expire` of the `shop.purge` job (`src/lib/erp/payments/gateway/jobs/handlers.ts:109`), enqueued hourly by pg_cron (`20270104000100:238`). DB-only (no Stripe call). Its updates fire the trigger of 3.6, so no second sweep function is needed. Other paths: Stripe `session.expired` event, begin stale loop, `payment_session_expire_stale` (`processing`, 24 h).
- Nothing runs it: pg_cron only enqueues; no `pg_net`, Worker cron, `.github` or `vercel.json` calls `POST /api/jobs/tick`. All jobs stay `queued` until a caller exists. **Production gate for the flag** (O-sched; flag stays off in production until then). Hourly is too coarse: new 10-minute `shop.expire` job (3.6).

## 1. Status model (D-O5: `expired` and `failed` are order statuses)

Order statuses: step 1 `draft, confirmed, in_progress, ready, delivering, completed, cancelled, awaiting_payment` plus **`expired`, `failed`**. "Unpaid set" = `awaiting_payment, expired, failed`. `cancelled` keeps its ERP meaning (staff cancel of a paid or draft order) and is never produced by this flow.

Transitions (all others illegal; nothing returns to `awaiting_payment`; `expired` and `failed` are **terminal for automation**, there is no reinstate):

| From | To | By | Condition |
|---|---|---|---|
| none | `awaiting_payment` | begin (flag on) | same transaction as checkout |
| `awaiting_payment` | `confirmed` | settle | valid facts, amount, currency, status still awaiting |
| `awaiting_payment` | `expired` (`cancel_reason payment_expired`) | trigger on checkout `expired` (Stripe event, begin loop, sweep) | status still awaiting |
| `awaiting_payment` | `failed` (`payment_failed`) | trigger on checkout `failed` (`async_payment_failed`) | idem |
| `awaiting_payment` | `failed` (`payment_review`) | `shop_checkout_review_resolve` (checkout in `review`, action `orders.awaiting.resolve`) | authorised, logged |
| `expired`/`failed` | none | late payment: money recorded, exception `late_payment`, checkout `review`; manual refund | no status change |
| `confirmed`+ | unchanged | `expired`/`failed` events after `paid` | trigger matches only `awaiting_payment` |

Closing timestamp: `cancelled_at` is reused as "closed at" for `expired`/`failed` (no new column); `cancel_reason` carries the cause. `confirmed_at` stays null, so `orders_number_required` (`number is not null or confirmed_at is null`) holds unchanged and no number is ever taken by an unpaid order.

### 1.1 Cleanest approach: one predicate, not N edits
Define once in SQL: `public.order_status_unpaid(p_status text) returns boolean language sql immutable parallel safe as $$ select p_status in ('awaiting_payment','expired','failed') $$` (execute to `authenticated`, `service_role`; revoke from `anon`/public like the other helpers) and once in TS: `UNPAID_ORDER_STATUSES` (and `isUnpaidOrderStatus`) in `src/lib/erp/orders/types.ts`, built from `OrderStatus` so enum parity stays enforced. Every reader uses the helper, so a future unpaid status is a one-line change. `check:consistency` gets a check that the SQL list equals the TS list (add next to `["orders","status","OrderStatus"]`).

### 1.2 Exact amendments to step 1 (migration `20270223000100_order_awaiting_payment.sql` in place; TS)
SQL file:
1. `orders_status_check`: add `'expired','failed'`.
2. Add `order_status_unpaid` (above) before first use.
3. `order_cost_summary` (line 26): `where o.status <> 'draft' and not public.order_status_unpaid(o.status) and ...`.
4. `customer_orders_list`, `customer_order_get`, `customer_order_reorder_lines`, `customer_cancel_order_of`, `customer_invoices_list`, `customer_invoice_document`, `shop_tracking_order`, `customer_support_create`, `customer_order_receipt_ref`: replace every `o.status <> 'awaiting_payment'` with `not public.order_status_unpaid(o.status)`. (These already cannot see unpaid orders because `shop_checkouts.order_id` stays null until paid, so this is defence in depth; keep it.)
5. `customer_custom_orders_list` (line 352): `o.status <> 'draft' and not public.order_status_unpaid(o.status)`.
6. `pod_milestone_email` (line 385): `o.status <> 'cancelled' and not public.order_status_unpaid(o.status)`.
7. `order_customer_stage` (new in the amended file, recreated from `20270222000100:12`, one added first arm): `when public.order_status_unpaid(status) then null`. Today unknown statuses fall into its `else` array lookup and would read as a production stage. Never exposed for unpaid orders; test it returns null.
8. Allow-list readers (dashboard, reports, calendar, notify scan, fairs balance, POD gate) are unchanged: positive lists exclude all three. Add one SQL test that inserts one order per unpaid status and asserts absence from them (step 1 AC 5).
TS (amend step 1 files):
- `types.ts`: add `Expired: "expired"`, `Failed: "failed"`, labels pt-BR `"Expirada"`, `"Falhou"` (keep `"Aguardando pagamento"`), export `UNPAID_ORDER_STATUSES`.
- `order-status-badge.tsx` (exhaustive `Record<OrderStatus,...>`): `Expired` neutral tone with a clock-off/timer icon, `Failed` negative tone with an alert icon; always icon + text.
- Replace the four ad-hoc filters with the constant: `orders.functions.ts:138` (`all`), `costs.functions.ts:257` (picker, plus `draft`), `fairs.functions.ts:299`, `customers.functions.ts:350`, using `.not("status","in",\`(${UNPAID_ORDER_STATUSES.join(",")})\`)`. `open`, `draft`, `completed`, `cancelled` filters unchanged.
- `npm run db:types` after the local apply.
Rollback of the amended step 1 before merge: drop the file.

## 2. Model, number, flag

- Link: `orders.checkout_id uuid references shop_checkouts(id) on delete restrict`, partial unique index, immutable once set (pattern `20270220000100:60`), `check (checkout_id is null or channel = 'site')`. `shop_checkouts.order_id` stays null until a successful promotion (so `shop_checkouts_order_state_check` is untouched, F1) and stays null on the late path (checkout `review`).
- Number (R1/D1): trigger `orders_number_assign` BEFORE INSERT OR UPDATE, default dropped, same expression as `20261005000800:22-23`. INSERT: if `number is null and status <> 'awaiting_payment'`. UPDATE: only when `old.status = 'awaiting_payment' and new.status = 'confirmed'`. Never for `expired`/`failed`. Separate guard: `number` immutable once set. Gaps from rolled-back `nextval` stay possible (O-gap, accountant).
- No reservation, receivable or cost estimates at begin. Do not widen `orders_receivable`/`orders_cost_estimates` (keyed on `old.status='draft'`). Settle stays the only writer of receivable and payment. Lock order: checkout, session, order.
- Stripe metadata: `reference_kind` + `reference_id` (checkout uuid) only (Sec M3). Update `shop-order-before-payment.md:18,65`.
- Flag `shop_settings.order_before_payment_enabled boolean not null default false`: whitelist key + `shop.manage` + `version`, toggles logged, begin reads the locked row. Off = byte-identical behaviour and no `awaiting_payment` row can exist. Settle, trigger, sweep and guards branch on data, never the flag (test: flag off with open awaiting orders still expire). After any awaiting row exists, rollback = flag off only.

## 3. Function changes

### 3.1 `orders_prepaid_guard` (F3)
INSERT with `prepaid` allowed for `status in ('confirmed','awaiting_payment')` and `channel = 'site'`; UPDATE rule kept.

### 3.2 `shop_order_create` and shipping snapshot
`p_awaiting boolean default false` (drop old overload, keep ACL). True: insert `awaiting_payment`, `confirmed_at null`, `customer_id null`, `prepaid`, `site`, `due_date = current_date`, set `checkout_id`, log `awaiting_payment` (today logs `'confirmed'`, `:941`). Legacy settle path asserts the returned order is `confirmed` (`settle_order_state`).
B1 blocker: `orders_shipping_snapshot` (`20270216000100:1209`, earlier `20270209000400:65`) copies the shipping snapshot only if checkout state is in `('awaiting_payment','processing','paid','review','expired')`; begin inserts `created`, so the order would get null `shipment_*` (then immutable by `orders_shipping_guard`) and no `order_shipping_costs`. Fix: recreate with `'created'` added. Test: snapshot and cost row equal the checkout's.

### 3.3 `shop_checkout_begin` (from `20270219000100`, same signature and final ACL, check `20270212000300:249`)
1. If flag on, after the checkout and `payment_sessions` inserts (`:321-336`): `shop_order_create(null, v_cur, current_date, ship_to || recipient, items, charges, 'checkout:' || v_id, null, true)` where items/charges come from `shop_checkout_order_payload(c)` built **from the checkout row** (shipping and tax, R6), shared with settle; assert `order_totals.agreed_cents = c.total_cents` else `checkout_blocked`.
2. Replay/reuse return the existing view (extend `shop_checkout_view` with `orderState` only; no `public_code`). Checkouts predating the flag stay legacy.
3. Stale loop: expires every non-reusable open checkout of the cart (and, by trigger, its order) before inserting a new one. **Supersede rule (24 h risk, section 4):** one cart never has more than one live awaiting pair.
4. **Per-account limit:** at most 5 awaiting orders per `account_id` (count of live awaiting orders joined via `checkout_id`); the 6th begin raises `awaiting_limit` (UI: pay or wait for an earlier one to expire). Default 5, owner may change (O-limit).
5. No customer row (F8).

### 3.4 `shop_checkout_settle` (from `20270111000100:86`; signature, ACL, review handler unchanged)
1. Replay (F1, R3, D3): arm 1 `c.state = 'paid' and c.paid_at is not null and c.order_id is not null` returns the stored answer (`duplicate_charge` rule kept); arm 2 `c.state = 'review' and c.paid_at is not null and exists (payment with s.provider, v_ref)` returns the stored ids with `status 'review'` and opens no exception (otherwise `settle_failed` blocks the refund).
2. After facts validation: `select * into o from orders where checkout_id = c.id for update`.
3. Promotion (`o.status = 'awaiting_payment'`): `o.currency = c.currency` else `currency_mismatch` (R5); customer insert (F8); `order_totals` equals `c.total_cents` and the payload helper else `settle_total_mismatch`; `update orders set status='confirmed', confirmed_at=now(), customer_id=v_customer, due_date=current_date where id=o.id and status='awaiting_payment'` (`not found` raises `settle_promote_failed`; number by trigger); log `awaiting_payment -> confirmed`; unchanged: receivable (`receivable_create` with explicit `p_base = c.total_cents`), payment, session, siblings, checkout `paid` + `order_id`, cart clear, email.
4. Late path (`o.status <> 'awaiting_payment'`, i.e. `expired`/`failed`/other). **Owner decision D-R4: manual review, refund proposed by default.** Never promote. Record the money: `receivable_create(..., p_base := c.total_cents)` then `receivable_set_due(rid, 0, 'Pagamento após expiração', 'order', o.id)` (shows as `to_refund_cents`, no phantom debt, R2); payment `on conflict do nothing`. Open `late_payment` with `order_status`, `checkout_state`; checkout to `review` with `paid_at`; `order_id` stays null; session `succeeded`; no email, no cart clear; return `review`. The order stays `expired`/`failed` (terminal). The "proposal" is the open `late_payment` exception (`details.proposed_action = 'refund'`, `receivable_id`) plus the existing `payment.exception` notification; staff refund through `payment_refund_request` (not blocked by `late_payment`; refundable = total). The refund-orphans job only retries refunds already requested and creates none. On a `failed` checkout the checkout stays `failed` with `paid_at` null and the session `failed` (guards forbid `failed>review`), so every staff view, `shop_checkout_review_resolve` and the retention exclusion key on the OPEN `late_payment` exception, never on checkout `review`. A second payment ref on the same late receivable opens `duplicate_charge` (money-open): staff resolve it first, then refund each payment (owner decision pending).
5. No order found: legacy path.
6. Failure inside 3: checkout `review`, exception, order stays `awaiting_payment`, sweep skips `review`. Way out (D2, implemented in `20270223000500`): `shop_checkout_review_resolve(p_checkout, p_reason)`, gated by action `orders.resolve_awaiting` (not auto-granted). It needs an open `late_payment`/`amount_mismatch`/`currency_mismatch`/`settle_failed` exception on the checkout (not checkout state `review`, so late payments on `failed` checkouts work), refuses a live checkout (`checkout_live`: created/awaiting_payment/processing, so no Stripe session is left behind a failed order), moves an awaiting order to `failed` (`payment_review`), logs once, and returns order code/number, buyer name/email, receivable and received cents for staff. It does NOT resolve the exceptions: they stay open until staff refund and close them with `payment_exception_resolve_staff` (the money of a mismatch is held outside the ledger). Money goes through the refund flow. Without it the flag stays off.

### 3.5 Guards (F6, F7, D8)
`order_lock` and `order_lock_for_lines` raise `order_awaiting_payment` when `order_status_unpaid(status)` (covers `expired`/`failed` too: no edits, no ERP cancel, no customer cancel). Same reject in `20261012000400:50,113,145`, `20261012000700:71`, `20261005001300:775`, `finalize_portal_attachment` (`20261012001100`). `order_refresh_status` (`20270117000100:62` and inline copies `:460`, `20270124000100:539`, `20270126000100:230`, latest only) skips unpaid statuses. F7 in T1: `pod_orders` reference guard (latest of `20270129000100:219`) raises when `o.number is null` with `is distinct from`; add `order_number_missing` to `pod_send_hard_blockers`.

### 3.6 Trigger and sweep
- Trigger `AFTER UPDATE OF state ON shop_checkouts WHEN (new.state in ('expired','failed') and old.state is distinct from new.state)` runs `shop_order_unpaid_close()` (security definer, revoked from everyone): `update orders set status = case new.state when 'expired' then 'expired' else 'failed' end, cancelled_at = now(), cancel_reason = ...` where `checkout_id = new.id and status = 'awaiting_payment'`; log row; never assigns a number; never touches other statuses.
- Sweep: existing `shop_checkouts_expire_due` stays as hourly backstop. New kind `shop.expire` (pg_cron enqueue every 10 min, bucketed dedupe): handler lists candidates via read-only `shop_checkouts_expire_candidates(p_limit 1..500, p_grace >= 0, default 15 min = O-grace)` (`for update of c skip locked`), **expires open sessions at Stripe first** (already completed/processing = skip; 404/expired = ok), then `shop_checkout_expire_one` per row in its own `begin ... exception` block. Hardened like `shop_checkouts_expire_due` (`security definer`, pinned `search_path`, service_role only, `checkout_sweep_invalid`). Never sweeps `processing`/`review`; not flag-gated. Alert if an awaiting order is older than `expires_at + grace + 1 h`.
- Delayed methods (MB Way, Multibanco, transfer) stay off with the flag until deadlines are confirmed (O-method): `completed` + unpaid keeps the checkout `processing`.

## 4. 24 h lifetime (D-O1)

Evidence: `shop_settings.checkout_ttl_minutes` check is `between 45 and 1440` (`20270105000050:9`), default 45; the checkout guard allows `expires_at` in `(now, now + ttl]` (`:63`); Stripe session lifetime must be 30 min to 24 h (`STRIPE_MIN/MAX_SESSION_LIFETIME_MS`, `src/lib/shared/payments/stripe/endpoints.ts:19-20`, enforced by `assertExpiresAt`, `requests.ts:71`); begin reuses a checkout only with more than 31 min left (`20270219000100:298`).
- Value: 1440 is allowed by the bounds, but a session created a few seconds after begin with `expires_at = begin + 24 h` has lifetime just under 24 h: any clock skew (Worker behind DB) breaks `assertExpiresAt`. Rule: begin uses `least(ttl, 1435)` minutes (constant `CHECKOUT_MAX_LIFETIME_MINUTES`), so "24 h" setting works; or set the setting to 1435. No bound or trigger change needed. Owner sets the setting (default stays 45 until they choose; flag rollout config).
- Reuse (31 min) is unchanged and now rarely binds: same cart and same request within 23.5 h reuses the same checkout and order; later it is expired and replaced.
- Session TTL: a customer returning after hours resumes the same order only while the Stripe session lives; "pay again" (step 4) expires the old session then inserts a new `payment_sessions` row. Under 31 min left: restart (new pair), as the doc already says.
- Sweep grace relative to a 24 h expiry is unchanged (15 min).
- Risks: (a) `shop_cap_reached` counts `created`/`awaiting_payment` checkouts until `expires_at` (`20270203000300:12-17`), so abandoned carts hold weekly/daily cap slots for 24 h instead of 45 min: owner decision O-cap (default: leave as is, monitor; alternative: cap counts only `processing`/`paid`/`review`); (b) unbounded unpaid orders: bounded by the supersede rule (one live pair per cart) and the per-account limit of 3.3.4, plus existing per-IP controls; (c) carts: `cart_ttl_days` (30) already outlives 24 h; the cart is not cleared at begin, only at settle; (d) analytics/erasure treat awaiting past `expires_at` as closed; (e) held PII for 24 h plus retention below.

## 5. Retention: 90 days (D-O3)

`shop.purge` new step `unpaid_orders_scrub` (service_role function `shop_orders_unpaid_scrub(p_limit, p_older_than interval default '90 days')`, batched, deadline-bounded like the other steps, idempotent):
- Target: `status in ('expired','failed')`, `checkout_id is not null`, `confirmed_at is null`, `cancelled_at < now() - 90 days`, and no `review` checkout and no open exception. Orders with a recorded late payment (review) are excluded until resolved.
- Scrubbed on the order: `delivery_address = null`, `notes = null`. Scrubbed on its checkout (if not already by `shop.purge` checkout retention): `ship_to`, `customer_email`, `customer_name`, `customer_phone`, `client_ip_hash`. Keep: ids, `public_code`, status, `cancel_reason`, totals, currency, lines (`order_items` carry product and price, no PII), timestamps. A `scrubbed_at` marker is optional; idempotency uses `delivery_address is not null`.
- Erasure by account (`20270202000800`): also scrub unpaid orders found via `checkout_id` (they have `customer_id null`); awaiting past `expires_at` counts as closed.
- Account display window: unpaid orders (`expired`/`failed`) stay listed to their owner for 30 days after closing, then drop from the account (data kept until scrub at 90). Awaiting orders show while live. Proposal, owner may change (O-window). Privacy notice states 90 days.

## 6. Access (Sec H1/H2/M1)

Pay, resume, "pay again" and the awaiting page only through a session-bound RPC (`c.account_id = customer_session_account(...)`); no email-only or code-only path; same `not_found` for missing and not-yours; `public_code` never in `success_url`; tracking shows a status label only. New readers (step 4): `security definer`, pinned `search_path`, revoked from `public, anon, authenticated`, granted to `service_role`, join `o.checkout_id = c.id and c.account_id = v_account`, return only UI fields; test that unpaid orders never appear in the existing customer readers. ERP list: actions `orders.awaiting.view`/`.resolve` (`actions.ts` + SQL, not auto-granted), `has_action`-gated RPC, and `orders`/`order_items` read RLS becomes `not order_status_unpaid(status) or has_action('orders.awaiting.view')` (otherwise `orders.view` reads PII through PostgREST).

## 7. Idempotency and races

| Case | Outcome |
|---|---|
| Duplicate webhook | replay arm 1; one payment, number, email |
| Duplicate late webhook | arm 2; 1 payment, 1 receivable, only `late_payment`, refund not blocked |
| Begin retry same idem | same pair (advisory lock, `orders_idempotency_key_uniq`, unique `checkout_id`) |
| Begin, different cart revision | old pair `expired`, new pair, one transaction |
| Late payment after expiry/sweep | 3.4.4; order stays `expired`/`failed`; to_refund; no POD/email |
| ERP/customer cancel of unpaid | impossible (`order_lock` guard) |
| `expired` after `paid` | trigger needs state change to `expired`; matches only awaiting |
| Two paid sessions | second never promotes; `duplicate_charge` |
| Settle vs sweep | both lock checkout first; loser takes the late path |
| Amount/currency mismatch | awaiting stays, checkout `review`, resolve action |
| Flag flipped mid-flight | data-driven path |

## 8. Review resolutions

| Id | Resolution |
|---|---|
| Int B1 | 3.2 shipping snapshot `'created'`, T2 |
| Int B2 | 0 verified; T6 scheduler + alert; prod gate (O-sched) |
| Int H1 | 3.6 Stripe expire first |
| Int H2, Fin R2, R4 | 3.4.4 (`p_base`, `receivable_set_due 0`, manual review + refund proposed: owner decided D-R4); the "honour if still valid" option is dropped |
| Int M1 | 3.6 delayed methods off (O-method) |
| Int M2 | 3.5 F7 in T1 |
| Int M3 | 3.3, section 6/7 pay-again expires old session; test both paid |
| Int Low | 2 metadata ids; flag-off sweep test; Stripe 404 tolerated |
| Fin R1, D1 | 2 number rules + immutability |
| Fin R3, D3 | 3.4.1 arm 2 |
| Fin R5, R6 | 3.4.3, 3.3.1 |
| Fin R7 | deferred to accountant (O-gap): gaps possible, order numbers are not invoice numbers |
| D2 | 3.4.6 resolve action in T3, else flag off |
| D4 | 3.2, 3.4.3, 3.6 log rows |
| D5, Sec M2 | 5 (90 days, fields listed) |
| D6 | 3.6 `for update of c skip locked`, per-row block |
| D7 | 2 link contract |
| D8 | 3.5 |
| Sec H1, H2, M1 | 6 |
| Sec M3 | 2 |
| Sec L1, L2 | 0, 3.6, 2 |
| F1-F8 | resolved in 1-3 (F5 by payment-keyed check; F9 unchanged) |
| Owner D-O5 (new statuses) | 1, 1.1, 1.2, 3.5, 3.6 |
| Owner D-O1 (24 h) | 4 |
| Owner D-O3 (90 days) | 5 |

## 9. Tasks (sequential, each independently reviewable; local DB only, never `npm run build`)

Common validation per task: `npm run typecheck`, `npm run lint`, `npm run format:check`; add `npm run check:consistency` (with `supabase start`) and `npm run db:types` when SQL or enums change. Migrations are applied only to the local database (`supabase db reset` or local apply); no remote migration, commit, push or live Stripe/Gelato without authorization. Money/webhook SQL tests go to `test-designer` first.

- **T1. Amend step 1 and add unpaid-status foundation.** Files: `20270223000100_order_awaiting_payment.sql` (section 1.2), `src/lib/erp/orders/types.ts`, `order-status-badge.tsx`, `orders/costs/fairs/customers` functions, `check:consistency` list check. AC: statuses `expired`/`failed` accepted by the CHECK; unpaid-status rows (one per status) are absent from ERP `all`, cost picker, fairs, customer lifetime, all customer readers, dashboard/reports/calendar; `order_customer_stage` returns null for them; SQL and TS unpaid lists equal; `OrderStatus` equals the CHECK. Reviewer: data-integrity-auditor, financial-auditor.
- **T2. Migration A (no behaviour change, flag off).** `orders.checkout_id` contract, flag column + whitelist + toggle log, number trigger + immutability + drop default, prepaid guard, `order_lock`/`order_lock_for_lines`/direct-write guards/`order_refresh_status`, F7, shipping snapshot `'created'`, new actions + RLS change, `shop_order_create(p_awaiting)`, payload helper. AC: ERP drafts, POS, test-mode shop checkout still produce numbered orders; awaiting insert without number works; `confirmed` without number fails; closing an unpaid order leaves `number` null and `order_number_seq` unchanged; every ERP write RPC raises `order_awaiting_payment` for each unpaid status; `pod_orders` insert for a null-number order raises. Reviewer: data-integrity-auditor, security-analyst.
- **T3. Migration B: begin.** `shop_checkout_begin` (3.3), `shop_checkout_view`, 1435-minute cap, per-account limit. AC: flag on: 1 checkout, 1 awaiting order, 0 customers, 0 receivables, shipping snapshot and cost row match, log row; flag off: no order; same-idem retry: same order; new revision: old order `expired`; 6th concurrent unpaid order for one account raises `awaiting_limit`. Reviewer: ecommerce-integrations, financial-auditor.
- **T4. Migration C: settle, trigger, resolve, expire candidates.** 3.4, 3.6 (trigger, `shop_checkouts_expire_candidates`, `shop_checkout_review_resolve`). AC: all scenarios of section 10; update `supabase/tests/L32.sql:291-304` to the manual-review rule. Reviewer: all four specialists.
- **T5. Retention.** `shop_orders_unpaid_scrub` + `shop.purge` step + erasure update (5). AC: only `expired`/`failed` orders older than 90 days are scrubbed; paid, `review` and young orders untouched; second run no-op. Reviewer: security-analyst, data-integrity-auditor.
- **T6. TS and ops.** `shop.expire` handler (Stripe first, tolerant), kind registration, 10-minute cron enqueue, scheduler calling `/api/jobs/tick` (option A of `scheduled-jobs-and-cron-api.md`, secret server-side only), stale-awaiting alert, `order_awaiting_payment`/`awaiting_limit` error map, flag switch in Settings (pt-BR), Stripe `expires_at` clamp check, metadata ids only. The caller of begin must always expire the returned `staleExternalIds` at Stripe, tolerating 404 and already-complete. AC: handler unit tests (Stripe skip/404/complete), typecheck, lint, consistency. Reviewer: ecommerce-integrations.
- **T7. Docs.** `pagamentos.md`, `vendas.md`, `ecommerce-gelato-pagamentos.md`, `shop-order-before-payment.md` (metadata, statuses, 24 h, retention), step 1 doc §1.3 and statuses. AC: no contradictions with this doc.
- **T8. Step 4 readers and actions** (per `docs/design/order-awaiting-payment-ui.md`): customer reader RPCs by `checkout_id` + account, ERP awaiting list RPC, pay/resume RPC. AC: section 6 tests.
- **T9+. UI per `order-awaiting-payment-ui.md`**: T9 ERP badges/list/read-only detail (states `Awaiting`, `Expired`, `Failed` as real statuses; `review` shown from the checkout exception), T10 account list/detail and pay CTA, T11 return page (poll up to 60 s, O-poll) and tracking step, T12 `design-review` at 360/768/1280. Each depends on T8; money flow screens need independent review.

## 10. Test scenarios

Doc list (duplicate webhook; webhook vs browser return; `expired` after `paid`; paid after expiry; begin retry same/different cart; two paid sessions; amount/currency mismatch; unpaid absent from reports, receivables, analytics, POD, calendar; Gelato blocked until paid) plus: begin then settle = 1 payment, 1 receivable, `confirmed`, number once, replay same ids; prepaid matrix; begin-expire leaves number null and sequence unchanged; duplicate late webhooks = 1 payment, 1 receivable, 0 `settle_failed`, refund request succeeds; late path `refund_pending`, `to_refund = total`, `to_collect = 0`, no overdue; mismatched order currency gives `review`; amount mismatch then resolve gives `failed` (`payment_review`); `async_payment_failed` gives `failed`; `completed`+unpaid does not promote; sweep skips `processing`/`review`; flag off still sweeps; supersede and per-account limit; 1435-minute cap; scrub only touches unpaid expired/failed; each unpaid status absent from every reader; Stripe metadata ids only; `success_url` has no `public_code`.

## 11. Owner input still open

O-grace (15 min), O-method (per-method TTL), O-roles, O-sched (tick host; blocks production flag), O-poll, O-list, O-pay, O-gap, O-limit (5 unpaid per account), O-cap (do open unpaid checkouts hold weekly/daily cap for 24 h), O-window (30 days in account). Decided: D-R4, D-O1, D-O3, D-O5.

## 12. Checkout PII scrub (owner authorized, implemented in `20270223000600`)

`shop_checkouts.scrubbed_at`; `shop_checkouts_guard` (copy of `20270216000100`) allows redaction only when `app.checkout_scrub = '1'`, the checkout is `expired`/`failed` with `paid_at` null and not scrubbed, and the new values are exactly the placeholders (`redacted+<id>@invalid`, `-`, null phone, null ip hash, `ship_to = {country}`); everything else stays frozen and `scrubbed_at` cannot change otherwise. `shop_orders_unpaid_scrub` (90 days) scrubs order and checkout together, skipping orders with an open exception or money received. `paid`/`review` checkouts keep their PII. Tests: `L110.sql`.

Review list and erasure (`20270223000700`): `shop_checkout_review_list` returns buyer name and email only to `orders.resolve_awaiting`; `orders.view_awaiting` alone gets order code, number, status and money without buyer contact details. `customer_account_erase` now, before deleting the account, closes the account's live awaiting orders, clears `delivery_address`/`notes` of its unpaid orders and redacts their checkouts through `shop_checkout_pii_scrub`; orders with an open exception, money received or a paid checkout (including `review`) keep the previous behaviour. A Stripe session of a live awaiting checkout closed this way is not expired at Stripe by the DB; a later payment becomes a late payment to refund.
