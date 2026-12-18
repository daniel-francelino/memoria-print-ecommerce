# Order awaiting payment, step 1: independent review

Scope: uncommitted step 1 (`supabase/migrations/20270223000100_order_awaiting_payment.sql`, TS mirrors and filters) against `docs/design/order-awaiting-payment-step1.md` and `docs/auditorias/order-awaiting-payment-integrity.md` (F5).
Method: read the migration, diffed every function body against its latest prior definition, read the TS diff, ran `npm run typecheck` (passes). Not run: `check:consistency` with a local DB, `lint`, local migration apply. Nothing was modified.

## Verdict

Approve with required follow-ups (no blocker). Behaviour is unchanged: no code path creates `awaiting_payment` yet, `number` keeps its default and unique, and all nine redefined functions match their latest prior bodies except the added predicate.

## Findings (severity-ranked)

### M1. Medium: `customer_support_create` was not filtered
- Evidence: latest body `20270220000100_order_public_code.sql:429-442` looks up `o.public_code = v_code or o.number = v_ref` through `shop_checkouts` and has no status predicate. Not in the new migration. The design's list (section 3B) also missed it.
- Impact: a signed-in customer can open a support ticket against their own unpaid order. In step 1 nothing is affected. From step 2 on, `select o.number into v_order` returns NULL for an unpaid order with a null number, so the call answers `not_found` by accident, not by design. If `number` is ever kept on unpaid orders, the order leaks into the ticket flow.
- Fix: add `and o.status <> 'awaiting_payment'` in a follow-up `create or replace` (copy from `20270220000100:386-`, or a later redefinition if one exists; I only found 20270212 and 20270220). Better, do it in the same migration since it is not applied anywhere yet. The migration file may still be edited before it is applied or merged.

### M2. Medium: `customer_order_receipt_ref` was not filtered
- Evidence: `20270221000100_customer_order_receipt_ref.sql:25-30`, same lookup, no status predicate. It is missing from the design and from the migration.
- Impact: low in practice (an unpaid order has no gateway receipt, so the result is `not_found`), but it breaks the "every customer lookup by code excludes unpaid" invariant that step 1 sets out to establish.
- Fix: add the same predicate; the function is new (not redefined elsewhere), so the copy source is that file.

### L1. Low: design and implementation disagree on the CHECK; the implementation is right
- Evidence: design 1.3 says `status = 'awaiting_payment' or number is not null`. The migration (`:6-7`) uses `number is not null or confirmed_at is null`, which is the F5 form.
- Assessment: correct, and it lets step 3 expire an unpaid order without a number. Caveat: the check now also permits a `draft`, `in_progress` or `cancelled` row with null number and null `confirmed_at`. Acceptable for step 1 because the default still fills `number` on every insert. Step 2 must make sure no ERP path sets `confirmed_at` without a number (the confirm paths all run with the default number, so this holds today).
- Action: update the design doc section 1.3 to say F5 form so the two documents do not contradict each other. Add the F5 acceptance tests (null number plus `confirmed_at` fails; null number with null `confirmed_at` succeeds for awaiting_payment, expired and cancelled; duplicate non-null fails).

### L2. Low: `""` boundaries
- `number ?? ""` is applied in `orders.functions.ts:192,273`, `costs.functions.ts` (picker and cost detail), `customers.functions.ts`, `fairs.functions.ts`, `invoices.functions.ts`.
- In step 1 `""` can never occur at runtime (no null numbers), so nothing leaks to the UI or to exports today. From step 2 on, an unpaid row reaching these mappers would show an empty label in titles such as `Confirmar ${order.number}?` (`order-status-actions.tsx:89`, `order-list-dialogs.tsx:25`), chat notices (`order-chat-panel.tsx:226,244`, which would send customers the text "pedido " with no code) and document preview titles. `listOrderCosts` (`costs.functions.ts:~393`) still casts `row["number"] as string` without a fallback, which is safe only because the view excludes unpaid rows.
- Fix (step 2/4, not now): a single helper such as `orderRef(number, publicCode)` falling back to `public_code` instead of `""`, and select `public_code` in these queries. Note this is the design's stated fallback ("display fallback `public_code` where available") and the implementation used the weaker `""`.

### L3. Low: `order_customer_stage` maps `awaiting_payment` to `awaiting_production`
- Evidence: `20270222000100_order_customer_stage.sql:30-35,42` (the `else 0` base rank). Callers are filtered in this step, and `shop_tracking_view(p_order)` takes an id, so no leak now.
- Fix: add an explicit `awaiting_payment` branch (for example return `'awaiting_payment'`) when step 4 or 5 exposes unpaid orders to the customer. Record it in the step 2 checklist.

### L4. Low: dashboard and filters
- `pipeline-card.tsx` uses a static `STATES` list and `orderStatusLabels[state]`, so it is not affected. I did not locate a status filter list that iterates `orderStatusLabels` or `OrderStatus`; the `listOrders` `all` branch filters unpaid out (`orders.functions.ts:137-138`). Explicitly choosing the status `awaiting_payment` in the list still returns unpaid rows (the `eq` branch). This is acceptable (no rows exist) and intended for the step 4 list, but it bypasses the dedicated-permission idea in the design. Decide in step 4.

## Verified OK

- Migration function copies: `customer_orders_list` (vs `20270222000100:48-106`), `customer_order_get`, `customer_order_reorder_lines`, `customer_cancel_order_of`, `customer_invoices_list`, `customer_invoice_document` (vs `20270220000100:191-384`), `shop_tracking_order` (vs `:564-580`), `customer_custom_orders_list` (vs `:842-`), `pod_milestone_email` (vs `20270222000100:139-180`, including the `exception when others` handler and the `in_production` branch). Only the status predicate differs. No regression of later fixes found (the 20270221 file does not redefine any of them). `create or replace` keeps ACLs and the `stable` and `security definer` attributes, which match.
- `orders_status_check`: original inline name is `orders_status_check` (`20261005000800_orders.sql:27-28`); the seven original values are preserved plus `awaiting_payment`. The drop uses the default name, so confirm it locally (the apply test covers this).
- `number`: dropping NOT NULL leaves the default and `unique` in place; Postgres allows many NULLs. Existing rows all have numbers, so the new check validates on add.
- View `order_cost_summary`: columns, order and types are identical to `20261005001100_costs.sql:215-232` (`create or replace view` would otherwise fail); the only change is `o.status not in ('draft','awaiting_payment')`. No later redefinition exists. `number` is now nullable in the view type, which is hidden by `as string` in `costs.functions.ts`; harmless while unpaid rows are excluded.
- TS mirrors: `OrderStatus.AwaitingPayment`, the label and the badge entry are present and exhaustive. `check:consistency` compares `["orders","status","OrderStatus"]` against the CHECK (`scripts/check-consistency` list at line 187). It only runs the comparison with a local DB, so run it with `supabase start`; I did not.
- Filters in `listOrders`, `searchOrdersForCosts`, `getCustomerOrders`, `getFairActivity` match the design table.
- `database.types.ts`: `number` becomes `string | null` only where the table is `orders` (and views that select it); the remaining 350-line growth comes from the migrations 20270213..20270222, which is expected and unrelated to step 1.

## Required before merge
1. Add `customer_support_create` (M1) and `customer_order_receipt_ref` (M2) predicates, or record a conscious deferral to step 2.
2. Update the design doc CHECK text (L1).
3. Run `npm run lint`, `npm run format:check` and `npm run check:consistency` with the local DB up, and execute the migration acceptance tests (null-number matrix, F5 cases).
