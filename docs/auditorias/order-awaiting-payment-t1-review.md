# Order before payment: T1 independent review

Scope: uncommitted T1 (migrations `20270223000100` amended, `20270223000200` new, `supabase/tests/L105.sql`, TS). Read-only reasoning; no DB command run. `20270223000300` and `L106` (parallel T2 work) ignored. `database.types.ts` not reviewed except nullability effects.

Verdict: APPROVE WITH CONDITIONS. No blocker for flag-off behaviour. Fix M1 and M2 before T2/T3 relies on these guards; the rest is low.

## Verified OK (evidence)

1. Function copies. Each `create or replace` body was diffed mechanically against its latest prior definition; only the intended lines differ.
   - `20270223000100` vs `20270222000100:48` (customer_orders_list), `20270220000100:191, 220, 267, 287, 338, 564, 842, 386`, `20270221000100:6`, `20270222000100:139` (pod_milestone_email) and `:12` (order_customer_stage): one added `not public.order_status_unpaid(o.status)` line each. `order_cost_summary` matches `20261005001100:215` plus the predicate.
   - `20270223000200` vs `20261005000800:165` (order_lock), `20261015000100:18`, `20270101000100:28` (prepaid guard), `20261005001300:763` (set_order_fair), `20270117000100:48` (order_refresh_status), `20270129000100:112` and `:181`, `20270216000100:1209`, `20270211000200:3` (shop_settings_set): only the intended changes. No later fix is regressed. ACLs survive `create or replace`.
2. Number trigger (`foundation:20-46`). With the flag off no unpaid row exists.
   - ERP drafts (`20261005000800:259`) and `shop_order_create` legacy inserts get a number from the BEFORE INSERT trigger (status not unpaid). Sequence expression is identical to the dropped default (`20261005000800:22-23`).
   - Unpaid insert and close consume no `nextval`. Only `awaiting_payment` to `confirmed` assigns one.
   - Trigger functions need no EXECUTE grant to fire; `nextval` now runs as owner, which is fine.
   - Legacy rows all have numbers (the column was NOT NULL), so `orders_number_status_check` (`:17`) validates; `unique` allows several nulls.
   - Guard `:34-42` blocks any change of a set number. No migration updates `orders.number` (grep).
   - Trigger order is alphabetical: assign, then guard; not conflicting.
3. Prepaid guard matrix (`:48-61`): INSERT prepaid requires status in (confirmed, awaiting_payment) and channel site; UPDATE rule unchanged. Flag off is unchanged.
4. `order_lock` guard (`:72`) fires only for unpaid statuses, none of which exist with the flag off. `order_lock_for_lines` inherits it through `order_lock`.
5. Migration order and idempotency on a clean reset: 100 creates `order_status_unpaid` before first use (view, functions, CHECK); 200 depends on 100 (function, nullable column). The `orders_status_check` name is the original inline name (no other migration redefines it). Both files are not idempotent on re-run; apply only through reset.
6. Actions: SQL keys (`foundation:628-631`) match `actions.ts` and the docs; not granted to roles; `requires` chain follows the `20261012000500:23` pattern. `check:consistency` regexes match the declaration forms (`[^=]*=\s*\[`).
7. TS filters use `unpaidOrderStatusesFilter` (PostgREST `in` list is valid). `number ?? ""` only affects nullability from regenerated types.

## Findings

### M1 (Medium, financial): invoice registration is not guarded for unpaid orders
`shop_invoice_register` (`20270112000100:94-100`) locks the order directly and only rejects `cancelled` for invoices; it never calls `order_lock`. A staff user with the invoice action could register an invoice against an `awaiting_payment`, `expired` or `failed` site order. T2 AC says "every ERP write RPC raises `order_awaiting_payment`".
Same class, direct `select ... for update` without `order_lock`: `chat_team_send` (`20261012000500:331`), `pod_shipping_method_override` (`20270209000400:171`), `custom_request_attach_order` (`20270127000100:260`), `custom_order_link_prepare` (`:310`), `decide_order_art` (`20261012000700:340`, portal only). Design 3.5 listed only attachments, reference links and fairs, so the implementation matches the list but the list is incomplete.
Fix: add `if public.order_status_unpaid(o.status) then raise exception 'order_awaiting_payment'` to those functions (latest copies), or add an `orders_unpaid_write_guard` on the child tables. At minimum guard `shop_invoice_register` and `custom_request_attach_order`. Add an SQL test enumerating the order-writing RPCs.

### M2 (Medium, integrity): toggle log can be bypassed by a non-boolean JSON value
`shop_settings_set` `foundation:582-587` logs only when `jsonb_typeof(...) = 'boolean'`, but the update at `:616-617` casts `(p_patch->>'order_before_payment_enabled')::boolean`. A string (`"true"`, `"on"`) or number (`1`) flips the flag with no log row.
Fix: raise `setting_invalid` when the typeof is not boolean (before the log insert), or compute the cast value once and log from it.

### L1 (Low): awaiting insert is not tied to a checkout
The prepaid guard allows an awaiting INSERT with any non-prepaid terms path only if `payment_terms` is not 'prepaid' (the guard returns early at `:51`). Nothing requires `checkout_id is not null` or `payment_terms = 'prepaid'` for unpaid statuses. Not reachable today (no insert RPC accepts a status), but cheap to harden.
Fix: `check (not public.order_status_unpaid(status) or (checkout_id is not null and payment_terms = 'prepaid'))`, added in T2 with a test.

### L2 (Low): `orders_checkout_id_immutable_trg` also blocks null to value
`foundation:11-14`. Stricter than the design pattern (`20270220000100:60`). Today the link is only set on INSERT, so no impact; document it, or relax if T4 needs to link after insert.

### L3 (Low): RLS gaps and cost
- `orders` and `order_items` policies are correct: `orders.view` holders no longer see unpaid rows, those with `orders.view_awaiting` do. `order_items` subquery runs under `orders` RLS (invoker), so no leak. Cost: two `has_action` calls per item row on large lists; acceptable, watch `EXPLAIN` on order lists.
- Other `orders.view`-only tables still expose unpaid order data: `order_status_log` (`20261005000800:864`), `order_charges` (`20270101000100:95`), `order_tasks`, `order_fulfillments`, `order_item_costs_calc`. They hold amounts and log lines, no address or PII, but they reveal existence and amounts of unpaid orders. Fix: align these policies with the same predicate through the parent order (or accept and document).

### L4 (Low): migration amended in place
Any local DB that already applied the previous `20270223000100` will not pick up the changes; `supabase db reset` is required. The step 1 doc states it is unpushed; confirm nobody applied it to a shared DB.

### Info
- Action keys are `orders.view_awaiting` and `orders.resolve_awaiting` (design text says `orders.awaiting.view/resolve`); parity SQL/TS/docs holds, but update the design doc in T7.
- `order_customer_stage` returns null for unpaid statuses; positive-list readers (dashboard, reports, calendar) were not re-verified line by line beyond sampling `20261005002200:135`, `20261005001800:118`.
- `L105.sql` was not executed or audited in depth (timeout); recommend a test for each M1 RPC and for M2.
