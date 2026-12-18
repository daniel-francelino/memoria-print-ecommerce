# Order before payment: step 1 design

Scope: item 1 of "Incremental sequence" in `docs/espacos/shop-order-before-payment.md`. Add status `awaiting_payment`, make `orders.number` nullable, filter every consumer. **No behaviour change**: nothing creates an `awaiting_payment` row yet (orders are still created at settle). Decisions follow the doc's recommendations (number assigned at payment, `public_code` shown before; no reservation). Critical zone: needs `ecommerce-integrations` + `financial-auditor` + independent review.

Evidence base: latest definition of each function across `supabase/migrations` (later migrations redefine earlier ones), plus `src`.

## 1. Migration

New file `supabase/migrations/20270223000100_order_awaiting_payment.sql` (last existing: `20270222000100_order_customer_stage.sql`). Never edit older files. Not applied to any remote DB (local `supabase start` only).

1. `alter table public.orders drop constraint orders_status_check;` then re-add `orders_status_check` with the 7 current values plus `'awaiting_payment'` (original inline unnamed check, `20261005000800_orders.sql:28-29`, auto-named `orders_status_check`; confirm the name locally before drop).
2. `alter table public.orders alter column number drop not null;` Keep the `default (... nextval('order_number_seq'))` and the `unique` constraint untouched in step 1 (Postgres unique allows many NULLs; default keeps today's numbering, so no behaviour change). Dropping the default and assigning `number` at promotion belongs to step 2.
3. Add `constraint orders_number_required check (number is not null or confirmed_at is null)`: a number is required once the order was confirmed; an order that never confirmed may lack one in any state, so unpaid orders can move to expired/cancelled (audit F5). Drafts keep a number through the default.
4. Replace the customer-facing readers in section 3 (SQL group B) with `create or replace` copies of their latest bodies plus the new predicate. Copy from the latest file, change only the predicate.
5. No change to `order_status_log` (free text columns, no check), `order_totals`, triggers, `shop_checkout_*`, RLS.

TS mirrors (enforced by `check:consistency`, `["orders","status","OrderStatus"]`; the CHECK comparison only runs with the local DB up, otherwise it prints a note and skips, so run it with `supabase start`):
- `src/lib/erp/orders/types.ts:4`: add `AwaitingPayment: "awaiting_payment"` to `OrderStatus`; add label in `orderStatusLabels` (`Record<OrderStatus,string>`, pt-BR, e.g. "Aguardando pagamento").
- `src/components/erp/orders/order-status-badge.tsx:14`: add entry to `Record<OrderStatus,...>` (exhaustive, typecheck forces it).
- `npm run db:types` regenerates `src/lib/shared/supabase/database.types.ts`: `orders.Row.number` becomes `string | null` (also Insert/Update already optional). This ripples to every TS reader of `orders.number` (see 3C). Run typecheck first to size it; fix by narrowing at the ERP mapping boundary (`number ?? ""` or `public_code`), not by editing generated types.
- Option for the lead, only if the ripple is large: defer step 2a "nullable number" to step 2 and keep step 1 to status plus filters. Recommended default stays as the doc says.

## 2. Why most readers are already safe

Readers using a positive allow-list (`status in ('confirmed','in_progress','ready','delivering'[,'completed'])`) exclude the new status automatically. Money paths are payment-based, not status-based. Real exposure is only negative predicates (`<> 'draft'`, `<> 'cancelled'`, `not in (...)`) and readers with no status filter.

## 3. Verified readers

### A. Already safe (allow-list or payment-based), no change
| Where | Predicate |
|---|---|
| `20261005001200_reports.sql:220`, `20270203000700_currency_safe_aggregates.sql:211` (open orders KPI) | `in (confirmed..delivering)` |
| `20261005001800_dashboard.sql:15,20,26,31,123,177` | `in (confirmed..delivering)` (stale-draft alert at :32 is `draft` only) |
| `20261005002200_calendar.sql:143,155` | allow-list (+`completed` at :143) |
| `20261005000800_orders.sql:825` (notify scan) | allow-list |
| `20261005001300_fairs.sql:1315`, `20261005001400_fairs_fixes.sql:73` (fair balance) | allow-list |
| `20270202002800_shop_analytics.sql:151` (`paid_orders`) | `pod_order_paid(o.id)` (payment-based) |
| `20270112000100_shop_invoices.sql:205` (`shop_orders_without_invoice`) | requires `shop_checkouts.paid_at is not null` |
| `20270114000100_pod_send_gate.sql:340` (`shop_order_overview`) | `shop_order_paid(o.id)` drives `paid`/blockers |
| `20270202002000_customer_cancel.sql:33` | `<> all (confirmed,in_progress,ready)` |
| `20270123000100_ops_panels.sql:84`, `20270129000100_pod_reprint.sql:990` | start from `pod_orders`/delivered attempts |
| `20261005000900_payments.sql:419`, `20261005001100_costs.sql:295` | one-time backfill `<> 'draft'`, already executed; no change |

### B. SQL to change (negative or no filter) in this migration
| File:line (latest definition) | Function | Current | New |
|---|---|---|---|
| `20261005001100_costs.sql:232` | order costs view (margin) | `o.status <> 'draft'` | `o.status not in ('draft','awaiting_payment')` (view: `create or replace`, same columns) |
| `20270222000100_order_customer_stage.sql:48-` (list body ~:78-84) | `customer_orders_list` | none (linked via `shop_checkouts.order_id`) | add `and o.status <> 'awaiting_payment'` |
| `20270220000100_order_public_code.sql:191-` (lookups at :210, :242, :281 `o.public_code = v_code or o.number = v_ref`) | `customer_order_get` and the two sibling lookups (tracking request/verify) | none | add `and o.status <> 'awaiting_payment'` |
| `20270220000100_order_public_code.sql:163` | `customer_order_view(p_order)` | none, called by getters | no change (callers filter) |
| `20270202001500_customer_custom_orders.sql:56` and `20270220000100:884` | custom orders list | `o.status <> 'draft'` | `o.status not in ('draft','awaiting_payment')` |
| `20270220000100:699`, `20270222000100:160` | `pod_milestone_email` lookup | `o.status <> 'cancelled'` | `o.status not in ('cancelled','awaiting_payment')` |
| `20270202001100_customer_reorder.sql:32`, `20270202002100_customer_invoices.sql:33,83`, `20270202002000_customer_cancel.sql:87` | reorder, invoices, cancel lookups by `o.number = v_ref` | none | add `and o.status <> 'awaiting_payment'` (null number already cannot match; this is defence in depth) |

Also covered beyond the table above (same predicate `and o.status <> 'awaiting_payment'`): `customer_invoice_document`, `shop_tracking_order`, `customer_support_create`, `customer_order_receipt_ref`.

Developer must re-confirm each body is the latest definition (`grep -n "function public.<name>"`) before copying; several are redefined (e.g. `customer_orders_list` in 3 files).

### C. TypeScript readers
| File:line | Current | New |
|---|---|---|
| `src/lib/erp/orders/orders.functions.ts:126-136` (ERP list) | `open` = allow-list; `draft`/`completed`/`cancelled` = `eq`; `all` = no filter | for `all` add `.neq("status","awaiting_payment")`; the dedicated list comes in step 4 |
| `src/lib/erp/costs/costs.functions.ts:255-258` (order picker) | `.neq("status","draft")` | `.not("status","in","(draft,awaiting_payment)")` |
| `src/lib/erp/costs/costs.functions.ts:421` (order cost detail by id) | none | no change in step 1 (by id; no unpaid row exists) |
| `src/lib/erp/fairs/fairs.functions.ts:296` (fair orders) | none | `.neq("status","awaiting_payment")` |
| `src/lib/erp/customers/customers.functions.ts:347` (customer orders, lifetime) | none | `.neq("status","awaiting_payment")` |
| `src/lib/erp/orders/order-library.functions.ts:62`, `chat.functions.ts:305`, `attachments*.ts`, `quotes.functions.ts:59`, `orders.functions.ts:228` | by id / `ilike number` search only | no change (no aggregation); `number` search on null is harmless |
| `orders.number` consumers typed `string` (e.g. `costs.functions.ts:182,395,451`, order columns/pdf/chat components) | `string` | fix compile errors from `string | null`; display fallback `public_code` where available |

## 4. Leave for later steps
- Step 2: drop default of `number` and assign at promotion; `shop_checkout_begin` creates the order; settle promotes (flag in `shop_settings`). **Triggers keyed on `old.status = 'draft'` must accept `awaiting_payment`**: `orders_receivable` (`20261005000900_payments.sql:400`), `orders_cost_estimates` (`20261005001100_costs.sql:277`), and any stock reserve on confirm. Without that, promotion would skip the receivable. Also negative guards `status in ('completed','cancelled')` in ERP write functions (`20261005000800_orders.sql:299,695,738`, attachments/art/quotes files) would let ERP edit an unpaid order: add an `awaiting_payment` reject there (or one shared guard) before step 2 creates rows.
- Step 3: `expired`/`failed` transitions, `late_payment` path, expiry loop (`20270105000100_shop_checkout.sql:390`).
- Step 4: ERP "Awaiting payment" list and `Action.Orders.*` permission (not auto-granted); resume payment; `pod_order_blockers` explicit status reject.
- Step 5: emails. Retention/RGPD for abandoned orders: owner/legal.

## 5. Risks
- Redefining customer-facing functions by copy risks dropping a later fix: diff each against the latest file.
- `string | null` ripple on `number`; keep fix mechanical.
- Money/webhook: step 1 does not touch `shop_checkout_settle`, `payments`, or webhooks. Flag for `financial-auditor`: receivable trigger and cost view predicates (revenue/margin must never include unpaid orders). Flag for `data-integrity-auditor`: `orders_number_required` check, unique with NULLs, and the `old.status = 'draft'` trigger assumption for step 2. `ecommerce-integrations`: confirm settle still creates the order with a number (default retained).
- check:consistency CHECK compare is skipped without a local DB: run with Docker/Supabase up or the status mirror drift goes unnoticed.

## 6. Rollback
Before merge: drop the file. After local apply: forward-only fix migration (never edit): re-add the original check (safe while no `awaiting_payment` rows exist, which is guaranteed in step 1), `alter column number set not null` (safe if no NULLs), drop `orders_number_required`, and restore previous function bodies. Revert TS mirrors in the same commit.

## 7. Developer tasks (in order)
1. `supabase start`; confirm `orders_status_check` name and `grep` the latest definition of every function in 3B.
2. Write the migration (section 1). AC: applies on a clean local DB; inserting a row with status `awaiting_payment` and null `number` succeeds, with other status and null `number` fails, a duplicate non-null number fails.
3. Update TS status mirrors (types, label, badge). AC: `OrderStatus` equals the CHECK list.
4. `npm run db:types`; fix `number | null` compile errors mechanically. AC: no `any`, generated file only changed by the script.
5. Apply 3C filters. AC: with a manually inserted local `awaiting_payment` order, it is absent from ERP list `all`, cost order picker, fair and customer order lists, customer account list/get/tracking/reorder/invoices/cancel.
6. Regression: existing local checkout flow (test mode) still creates a numbered `confirmed` order at settle.
7. Validate: `npm run typecheck`, `npm run lint`, `npm run check:consistency` (with local DB), `npm run db:types`, `npm run format:check`. Never `npm run build`. Report only what ran. Money/settle tests: propose to `test-designer`; no remote migration, commit or push without authorization.
