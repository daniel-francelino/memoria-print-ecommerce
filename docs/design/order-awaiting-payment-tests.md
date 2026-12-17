# Order before payment: test scenarios

Source: `order-awaiting-payment-step2.md` rev 3 (§4 table, §7, §9, §10), audits `order-awaiting-payment-*.md`. Design only, no implementation.

Layers: **SQL** = `supabase/tests/L<n>.sql` (psql, `begin ... rollback`, `pg_temp.expect(sql, error_prefix)`, `as_role`, local DB only; run per file header or `npm run test:db`; take the next free L number, one file per task, T4 also edits `L32.sql:291-304`). **VT** = vitest co-located `*.test.ts` (pattern `jobs/handlers.test.ts`). **MAN** = manual/browser, local, Stripe test mode.
Priority: P0 = money/data loss, blocks the flag; P1 = must pass before merge; P2 = hardening.
Common setup (SQL): flag on via `shop_settings`, one account, one cart with a PT-market authorial item, `shop_checkout_begin`; settle facts via the `pg_temp.facts(ref, amount, currency)` helper of L32. Finding ids: F/R/D/Sec/Int per the audits; H/B = Int H/B.

## T1 Unpaid-status foundation (SQL + VT)

| Id | Scenario | Layer | Setup | Expected | Finding | Pri |
|---|---|---|---|---|---|---|
| A01 | CHECK accepts `awaiting_payment`,`expired`,`failed`; rejects unknown | SQL | insert one order per status, one bogus | 3 ok, bogus fails | D-O5 | P1 |
| A02 | One order per unpaid status absent from ERP readers | SQL | the 3 rows + a confirmed control | `order_cost_summary`, dashboard, reports, calendar, notify scan, fairs balance, POD gate return only the control | F6, step1 AC5 | P0 |
| A03 | Same rows absent from every customer reader (list, get, reorder, cancel_of, invoices, receipt_ref, tracking, support_create, custom list) | SQL | link orders to account, run each as that account | 0 rows / `not_found` | Sec H1 | P0 |
| A04 | `order_customer_stage` null for each unpaid status | SQL | call function | null, not a production stage | 1.2.7 | P1 |
| A05 | `pod_milestone_email` excludes unpaid | SQL | rows above | none selected | 1.2.6 | P1 |
| A06 | SQL `order_status_unpaid` list equals TS `UNPAID_ORDER_STATUSES`; `OrderStatus` equals CHECK | consistency + VT | `npm run check:consistency`; VT asserts constant contents and `isUnpaidOrderStatus` for all statuses | equal; only the 3 true | 1.1 | P1 |
| A07 | ERP list filters (`all`, cost picker, fairs, customer lifetime) use the constant | VT (query-builder spy) or MAN | seed unpaid rows | rows hidden; `open/draft/completed/cancelled` unchanged | 1.2 TS | P1 |
| A08 | Badge renders `Expirada`/`Falhou`/`Aguardando pagamento` with icon+text | VT (exhaustive Record) / MAN | render | label + icon present | D-O5 | P2 |
| A09 | Analytics/funnel and customer lifetime value exclude unpaid | SQL | rows + totals | totals unchanged | F6 | P1 |

## T2 Migration A: model, number, guards (SQL)

| Id | Scenario | Setup | Expected | Finding | Pri |
|---|---|---|---|---|---|
| B01 | Awaiting insert gets no number; `confirmed` insert gets one | insert both | null / assigned | R1, F5 | P0 |
| B02 | Update to `confirmed` without number is impossible: `awaiting->confirmed` assigns number | promote | number assigned once | R1 | P0 |
| B03 | Close awaiting to `expired`/`failed` leaves number null; `order_number_seq` unchanged | read seq before/after N closes | null, seq equal | F5, R1 | P0 |
| B04 | Cancel/expiry sandwiched between two paid orders: numbers contiguous (no gap from unpaid) | paid, expire x3, paid | consecutive numbers | R1, R7 | P0 |
| B05 | `number` immutable once set; update raises | change number | error | D1 | P0 |
| B06 | Rolled-back promote (forced failure) may leave a gap; documented, not asserted as fail | savepoint rollback | no crash; order still awaiting | R7 | P2 |
| B07 | Transition table: every illegal pair raises/no-op (`expired/failed -> awaiting/confirmed/anything`, `confirmed -> awaiting`, awaiting -> `cancelled`) | loop all pairs via owner update | only table rows succeed; expired/failed terminal | F4 | P0 |
| B08 | Prepaid guard matrix: prepaid insert OK only for (`confirmed`|`awaiting_payment`, `site`); POS/ERP prepaid rejected; UPDATE rule kept | matrix | per 3.1 | F3 | P1 |
| B09 | `checkout_id` unique (partial), immutable once set, requires `channel='site'` | dup, change, non-site | errors | D7 | P1 |
| B10 | Every ERP write RPC, `order_lock`, `order_lock_for_lines`, direct-write guards, `finalize_portal_attachment` raise `order_awaiting_payment` for each unpaid status | loop statuses x RPC list (20261012000400, 20261012000700, 20261005001300) | error each | F6, D8 | P0 |
| B11 | `order_refresh_status` skips unpaid statuses (latest definition only) | add item/work row, refresh | status unchanged | F6 | P1 |
| B12 | `pod_orders` insert for number-null order raises; `pod_send_hard_blockers` has `order_number_missing` | null-number order | error / blocker | F7 | P0 |
| B13 | Shipping snapshot copied when checkout is `created` (order shipment_* and `order_shipping_costs` equal checkout's) | begin flag on | equal, immutable after | B1 | P0 |
| B14 | `shop_order_create(p_awaiting)`: awaiting order, `confirmed_at null`, `customer_id null`, `due_date`, log `awaiting_payment`; legacy path returns `confirmed` | call both | per 3.2; legacy asserts state | F2 | P1 |
| B15 | Regression: ERP draft, POS, flag-off test-mode checkout still numbered and byte-identical | existing L-series (run all) | pass | step1 | P0 |
| B16 | RLS: `orders.view` without `orders.awaiting.view` cannot read unpaid orders/items via PostgREST role; with action can; actions not auto-granted | as_role | 0 rows / rows | Sec H2 | P0 |
| B17 | Flag whitelist key requires `shop.manage` + `version`; toggle logged | update as_role | per rules | 2 | P1 |
| B18 | Flag off: begin creates no order, no awaiting row can exist | begin | checkout only | 2 | P0 |

## T3 Begin (SQL)

| Id | Scenario | Setup | Expected | Finding | Pri |
|---|---|---|---|---|---|
| C01 | Flag on begin: 1 checkout, 1 awaiting order, 0 customers, 0 receivables, 0 payments, 0 cost estimates, log row; `agreed_cents = total_cents` | begin | counts as stated | F8, R6 | P0 |
| C02 | Order totals built from checkout row (shipping, tax), not browser input; mismatch raises `checkout_blocked` | tamper payload in test | blocked | R6 | P0 |
| C03 | Same idempotency key retry: same checkout and order, no duplicate | begin x2 | 1 pair | F2, D7 | P0 |
| C04 | Concurrent begin same key (2 sessions or pgbench) | parallel | 1 pair, no deadlock | race | P1 |
| C05 | New cart revision: old pair `expired` (trigger), new pair, one tx; never two live pairs per cart | begin, edit cart, begin | old expired, 1 live | F4, 3.3.3 | P0 |
| C06 | Reuse only when more than 31 min left; under 31 min restarts a new pair | set `expires_at` | reuse / new | 4 | P1 |
| C07 | `expires_at` uses `least(ttl,1435)` min; setting 1440 works; Stripe lifetime within 30 min..24 h | ttl 1440 | 1435 | 4 | P1 |
| C08 | Per-account limit: 6th live awaiting raises `awaiting_limit`; expired ones not counted; concurrent 6th/7th (advisory lock) | create 5 | error on 6th, never 7 live | O-limit | P1 |
| C09 | Replay view returns `orderState`, never `public_code` | view | field present/absent | Sec H1 | P1 |
| C10 | Begin after flag turned off: legacy checkout; existing awaiting untouched | toggle | per data | flag | P1 |
| C11 | Cap: open unpaid checkouts hold cap slots until expiry (document actual behaviour) | cap=1 | matches O-cap decision | 4a | P2 |

## T4 Settle, trigger, resolve (SQL; money, highest priority)

| Id | Scenario | Setup | Expected | Finding | Pri |
|---|---|---|---|---|---|
| D01 | Begin then settle: 1 payment, 1 receivable (`p_base=total`), order `confirmed`, number once, `confirmed_at`, customer created, cart cleared, 1 email, session `succeeded`, log `awaiting_payment->confirmed` | settle | counts exact | F1, F8 | P0 |
| D02 | Duplicate webhook (same ref x3, concurrent too) | settle again | same ids returned; 1 payment, 1 number, 1 email, 1 receivable | F1, D3 | P0 |
| D03 | Webhook vs browser return: browser return path (`success_url` read) never promotes or changes order/payment; only settle does | call return reader before and after settle | no state change before settle; status polling reflects | CLAUDE §4 | P0 |
| D04 | Browser return before webhook: order still awaiting, no email | read | awaiting | same | P0 |
| D05 | `expired` event after `paid`: order stays `confirmed`, checkout stays `paid` | settle, then expire event/trigger | unchanged | §7 | P0 |
| D06 | Paid after expiry (sweep first): no promotion, order `expired`, payment recorded, `late_payment` exception with `order_status`/`checkout_state`, checkout `review`, `paid_at` set, `order_id` null, session `succeeded`, no email, cart not cleared, returns `review` | expire then settle | per 3.4.4 | F4, R4 | P0 |
| D07 | Paid after `failed` (`async_payment_failed`) and after payment_review failure: same as D06 | variants | same | F4 | P0 |
| D08 | Late path money: receivable created then `receivable_set_due 0`; `to_refund_cents = total`, `to_collect = 0`, no overdue, no phantom debt, refund proposal exists for finance/support | read receivable views | per R2 | R2, R4 | P0 |
| D09 | Duplicate late webhook x3: 1 payment, 1 receivable, only `late_payment` exception, 0 `settle_failed`, refund request not blocked | settle again in `review` | arm 2 replay | D3, R3 | P0 |
| D10 | Refund request on late payment succeeds (refund-orphans path 20261208000100) and `payments` rows never edited | request refund | refund row, payments untouched | CLAUDE §4 | P0 |
| D11 | Cancel race: begin, trigger expiry mid-settle; both lock checkout first; loser takes late path or replay; never double effect | two sessions (pgbench) | exactly one of confirmed / late | F4, §7 | P0 |
| D12 | Two paid sessions same checkout (different refs): 2nd never promotes; `duplicate_charge` raised, both payments recorded, one order confirmed | settle ref A, ref B | 1 confirmed, exception | F9, Int M3 | P0 |
| D13 | "Pay again": old session expired before new row; test both-paid case | create session2, pay both | per D12 | Int M3 | P1 |
| D14 | Amount mismatch (facts amount != total): order stays awaiting, checkout `review`, exception, session handled; no number | settle | per 3.4.6 | R5 | P0 |
| D15 | Currency mismatch (facts vs checkout; order vs checkout) | settle | `currency_mismatch` -> review, awaiting kept | R5 | P0 |
| D16 | `settle_total_mismatch` when order totals != checkout | corrupt order total | review, no promote | R6 | P0 |
| D17 | Resolve: `shop_checkout_review_resolve(cancel)` requires `orders.awaiting.resolve`; order -> `failed` (`payment_review`), exception resolved, logged; unauthorised role denied; resolve on non-review checkout rejected | as_role | per 3.4.6 | D2 | P0 |
| D18 | `completed` with unpaid status does not promote; checkout stays `processing` | event | no change | Int M1 | P0 |
| D19 | `async_payment_failed` -> order `failed`; `session.expired` -> `expired` with `cancel_reason`, `cancelled_at` set | triggers | per table | 3.6 | P0 |
| D20 | Trigger only matches `awaiting_payment`; never touches other statuses; never assigns number | fire on confirmed order | unchanged | 3.6 | P0 |
| D21 | No order found for checkout: legacy settle path unchanged | legacy checkout | old behaviour | 3.4.5 | P1 |
| D22 | Gelato/POD blocked until paid: no `pod_orders` for unpaid, late, or review orders; created only after promotion | settle paths | none until confirmed | CLAUDE §4 | P0 |
| D23 | Update `L32.sql:291-304` to the manual-review rule; rest of L32 still green | run | pass | D-R4 | P0 |
| D24 | Settle failure inside promote: transaction rolls back to checkout `review`, order still awaiting, sweep skips `review` | inject failure | per 3.4.6 | F4 | P1 |
| D25 | Flag off with open awaiting orders: settle, trigger, sweep still act | flag off | still expires/settles | 2 | P0 |
| D26 | Stripe metadata contains only `reference_kind`, `reference_id`; `success_url` has no `public_code` | VT on request builder | exact keys | Sec M3, H1 | P1 |

## T5 Retention (SQL)

| Id | Scenario | Setup | Expected | Finding | Pri |
|---|---|---|---|---|---|
| E01 | Scrub only `expired`/`failed`, `checkout_id` set, `confirmed_at` null, closed more than 90 days | mixed set | only target scrubbed (`delivery_address`, `notes`; checkout PII fields) | D5, Sec M2 | P0 |
| E02 | Untouched: paid/confirmed, `review` checkout, open exception, awaiting, closed under 90 days | set | unchanged | D5 | P0 |
| E03 | Idempotent: second run scrubs 0 | rerun | no-op | D5 | P1 |
| E04 | Totals, status, `cancel_reason`, lines, codes preserved | after scrub | intact | D5 | P1 |
| E05 | Batch limit and deadline honoured | `p_limit=1` | partial, resumable | D6 | P2 |
| E06 | Account erasure also scrubs unpaid orders via `checkout_id`; awaiting past `expires_at` treated closed | erase | scrubbed | Sec M2 | P1 |
| E07 | Account display window: unpaid expired/failed listed 30 days after close, then hidden | time travel | per O-window | O-window | P2 |

## T6 TS and ops (VT, MAN)

| Id | Scenario | Layer | Setup | Expected | Finding | Pri |
|---|---|---|---|---|---|---|
| F01 | `shop.expire` handler expires Stripe session first, then `shop_checkout_expire_one` | VT | mock gateway + rpc | call order Stripe then DB | Int H1 | P0 |
| F02 | Stripe session already `complete`/`processing`: skip row, no DB expiry | VT | mock | skipped | Int H1 | P0 |
| F03 | Stripe 404/already expired tolerated, DB expiry proceeds | VT | mock | proceeds | Int Low | P1 |
| F04 | Stripe other error: row left for next tick, others continue | VT | mock throws | isolated | D6 | P1 |
| F05 | Candidates read-only, `skip locked`, `p_limit` 1..500, `p_grace` 15 min default and >= 0; excludes `processing`/`review`; two concurrent sweeps do not double-process | SQL | pgbench / 2 sessions | disjoint | D6 | P0 |
| F06 | Sweep idempotent: rerun expires 0 more; per-row failure (exception block) does not abort batch | SQL | inject bad row | others done | D6 | P1 |
| F07 | Sweep vs settle on same checkout (see D11) | SQL | parallel | one outcome | Int B2 | P0 |
| F08 | Sweep function ACL: service_role only, invalid args raise `checkout_sweep_invalid` | SQL | as_role anon/authenticated | denied | Sec L2 | P1 |
| F09 | Job kind registered, 10-min dedupe bucket, enqueue not duplicated within bucket | VT/SQL | enqueue twice | 1 job | Int B2 | P1 |
| F10 | Scheduler actually calls `/api/jobs/tick` with server-only secret; unauthenticated call rejected | MAN + VT | local | 401 without secret; jobs leave `queued` | Int B2, O-sched | P0 |
| F11 | Stale-awaiting alert fires when order older than `expires_at + grace + 1 h` | SQL/VT | age row | alert | Int B2 | P1 |
| F12 | Error map: `order_awaiting_payment`, `awaiting_limit` to pt-BR messages | VT | map | exact strings | 3.3.4 | P2 |
| F13 | Stripe `expires_at` clamp: `assertExpiresAt` accepts begin+1435 min, rejects under 30 min / over 24 h | VT | boundaries | per bounds | 4 | P1 |
| F14 | Settings flag switch (pt-BR), version conflict handled | MAN | UI | toggles, logged | 2 | P2 |

## T8 Access control and readers (SQL)

| Id | Scenario | Setup | Expected | Finding | Pri |
|---|---|---|---|---|---|
| G01 | Pay/resume/pay-again RPC with matching account succeeds | as account A | returns UI fields only | Sec H1 | P0 |
| G02 | Other account, anonymous, email-only, code-only: same `not_found` as missing id | as B / anon | identical error | Sec H1, M1 | P0 |
| G03 | New readers ACL: revoked from `public, anon, authenticated`, granted `service_role`; pinned `search_path` | as_role each | denied | Sec H2 | P0 |
| G04 | Readers join `checkout_id` and account; do not leak `public_code`, PII of others | inspect output | UI fields only | Sec H1 | P1 |
| G05 | ERP awaiting list needs `orders.awaiting.view`; resolve needs `.resolve`; neither granted to existing roles by migration | as_role | per action | O-roles | P0 |
| G06 | Tracking shows status label only for unpaid | call | label only | Sec M1 | P1 |
| G07 | Customer/ERP cancel of unpaid impossible | call cancel RPCs | `order_awaiting_payment` | F6 | P0 |

## Manual end-to-end (MAN, local, Stripe test mode, after T4 and T6)

| Id | Scenario | Expected | Pri |
|---|---|---|---|
| M01 | Checkout, close tab, pay later via resume within 24 h | one order, confirmed, one email, numbered | P1 |
| M02 | Let session expire (sweep tick), then pay via Stripe CLI replay | order stays `expired`, appears as to-refund in finance, no POD | P0 |
| M03 | Stripe CLI resend of same `checkout.session.completed` x3 | no duplicates | P0 |
| M04 | Return page before webhook: shows pending, polls, then confirmed only after webhook | no premature confirmation | P0 |
| M05 | Flag off after awaiting rows exist: orders still expire and settle | per D25 | P1 |

## Notes
- Run order for the developer: write each group with its task; T4 groups D and F05-F07 are the gate for flag-on. Execute the whole L-series after T2 and T4 (B15).
- Concurrency cases (C04, D11, F05, F07) use two `psql` sessions or `supabase/tests/pgbench`; not expressible in a single rolled-back transaction.
- Not covered (open owner items): O-gap invoice numbering, O-method delayed methods (kept off), O-cap behaviour beyond C11.
