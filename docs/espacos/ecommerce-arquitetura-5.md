# E-commerce Phase 5: custom orders and cross-border after-sales (L59 detail)

Status: design for L60 to L63. Implemented **off** (DI-16). Parent: `ecommerce-arquitetura.md` (T5.x), roadmap Phase 5 (US5.1 to US5.7). Names are proposals. Gelato facts stay `[confirmar]` until sandbox-verified.

## Decisions adopted (DI-17, owner approval pending)

- **D10:** custom paid in full on quote acceptance; deposit only with written agreement (no deposit model in code).
- **D14:** meet each country's legal minimum and show it; extra policy only by owner decision.
- **D15:** reprint without new charge when the team confirms the production fault; cost recorded.
- **D35:** resend by brand error paid by brand; by customer refusal/error paid by customer; reprint to same destination until Gelato confirms the hub.

## Shared rules

- Money: integer cents, explicit currency; server computes everything. Refund only via gateway API (`refund_payment`), never editing `payments` (immutable). Revenue != cash received != profit: Gelato cost of reprint/resend enters margin as cost, not as negative revenue.
- Critical zone for all lots: CR + specialist. Backend functions guarded by `has_action`, optimistic `version`, RLS reads. New actions are NOT auto-assigned to roles (DI-10).
- No invented VAT, consumer-law, withdrawal-period or custom-goods-exception rules: every legal/fiscal item is **owner/jurist/accountant-pending** and configured as data per country, empty by default (feature off for a country without it).
- Reuse the pod ledger: `pod_orders` (attempts, `-R{n}` reference, partial unique live index, guard), `pod_send_gate`, `pod_resend`, `pod_cancel`, `order_charges`, `receivables`, `payment_sessions(kind='receivable')`, `payment_disputes`, `payment_exception_open`.

## T5.1 Custom order to OS to payment link (L60)

- **Contract:** `site_custom_requests` (status new/contacted/converted/discarded, has customer_id) is converted to an order (`offer='custom'`, line `art_approval=true`) with a quote (`send_order_quote`, versioned). Customer accepts via portal (`resolve_order_portal`); only then a receivable is created for the full quoted total (D10) and a payment link (`payment_session_create`, kind receivable) in the customer's currency.
- **Reuse:** `send_order_quote`, `receivable_create`, `payment_session_create`, existing OS/portal, `site_custom_requests`. Link amount = accepted amount (server-derived, never from the browser).
- **Add:** `convert_custom_request(request, ...)` (sets `converted`, links order; one order per request, idempotent); `orders.quote_accepted_at/version` check if not already present (verify; reuse before adding); link creation refuses without acceptance; new quote version invalidates acceptance and open sessions.
- **Action:** reuse `Action.Pod.Link`/existing order and payments actions; no new action expected.
- **States:** request new > contacted > converted; quote sent > accepted | superseded; receivable open > paid (via Stripe webhook only).
- **Open:** DI-16 off means no public custom form flow until enabled.

## T5.2 Art-approved gate (L60)

- **Contract:** `pod_send_gate` already blocks `art_not_approved` (line `art_approval or offer='custom'` with `approved_at` null), a hard blocker (no manual override). Phase 5 adds: **a new art version clears `approved_at`** and requires new approval; approval records version, timestamp, who (customer via portal or team on customer's behalf, with reason); one approval per version.
- **Reuse:** gate, `order_items.approved_at`, `order_line_changes`, attachments/print files. Send needs paid enough (existing `no_payment`) **and** approved art.
- **Add:** `art_versions` (or version column on the print attachment; decide by reading `order_line_changes` first), `art_approve(item, version)` and invalidate trigger on art replacement after approval. Approved version hash must equal the print file sent to Gelato (`print_file_invalid` check reuses).
- **States:** pending > approved(v) > invalidated (new version) > approved(v+1); post-send changes are blocked (cancel/reprint instead).
- **Action:** none new (approval is customer or existing order-edit action).

## T5.3 Returns and `return_requests` (L61)

- **Contract:** customer or team opens a return for an authorial (not custom) order within the country window (D14/D35 data). Team approves/rejects; on received, a refund is requested through the existing refund flow (`refund_payment` > Stripe API > webhook confirms).
- **Add:** table `return_requests` (`id`, `order_id`, `order_item_ids`/lines, `country`, `reason`, `state requested|approved|rejected|received|refunded|closed`, `requested_at`, `decided_by`, `refund_id null`, `shipping_cost_bearer brand|customer`, `version`). Functions `return_request_open`, `return_request_decide`, `return_request_receive` (service/has_action). Tracking page shows "return requested".
- **Money:** refund amount <= captured minus prior refunds; return shipping cost recorded per D35, never netted into `payments`. Custom orders refused unless the country exception is confirmed by jurist (D14); window and exceptions are per-country config, **pending jurist**.
- **Action (new):** `Action.Returns.View`, `Action.Returns.Decide` (module name to confirm); SQL + `check:consistency`; not assigned to roles.
- **State rule:** forward-only; `refunded` only after refund confirmed by webhook.

## T5.4 Reprint with cost (L62)

- **Contract:** fault described with photo; team approves (D15); a new `pod_orders` attempt is created with `reason` (`initial|resend|reprint|...`), no new customer charge.
- **Reuse:** `pod_resend` supersedes a **failed** attempt; reprint is different (original delivered/produced), so it needs its own attempt path that keeps the old row frozen.
- **Add:** `pod_orders.reason` (enum, default `initial`; not in mutable list), `reprint_requests` or fields on `return_requests`-like table (`defect_note`, `photo_attachment`, `approved_by`); `pod_reprint(order, request, actor)` reusing `pod_send_claim`/guard; reference `-R{n}` stays deterministic, one live attempt at a time. Gate still applies (art approved, address valid); payment check passes via original payment.
- **Money:** Gelato billed cost saved in `billed_cents` of the new attempt, recorded as production cost (margin), `cost_bearer brand|customer` per D35; no `payments` row, no revenue.
- **Action (new):** `Action.Pod.Reprint` (not auto-assigned).
- **Open:** hub/destination for reprint `[confirmar]` with Gelato.

## T5.5 Dispute evidence pack (L63)

- **Contract:** on Stripe dispute (already ingested into `payment_disputes` with `evidence_due_at`), the order screen assembles an evidence pack: ship-to copy, tracking (`pod_shipments`), customer e-mail/notification log, art approval record, terms accepted, order and payment ids. Deadline visible; team reviews and submits via Stripe API.
- **Reuse:** `payment_disputes`, `payment_exception_open`, alert jobs, `pod_send_gate` already blocks send while disputed.
- **Add:** `dispute_evidence_build(dispute)` (read-only snapshot, minimized PII), `payment_disputes` submit state (`evidence_submitted_at`, `submitted_by`) via a gateway method `submitDisputeEvidence` behind `PaymentGateway` (test mode first). Outcome (won/lost) from webhook only; loss books a loss, not an edit of `payments`.
- **Action:** reuse `Action.Payments.Resolve` or new `Action.Payments.Dispute` (decide in L63; not auto-assigned).
- **Money:** disputed amount + fee are cost/loss lines; cash != revenue until outcome.

## T5.6 Cross-country exceptions (L63)

- **Contract:** exception types: delivery failed, customs hold, invalid address, return to sender. Each has procedure, response deadline, and cost bearer (D35). Source: Gelato status events (4B) or manual team entry.
- **Reuse:** `pod_exceptions` panels (L49/L50 ops panels), `pod_resend`, `pod_cancel`.
- **Add:** `pod_exceptions.kind/bearer/cost_cents/currency` (or extend existing type), `cost_bearer` set by team; resend uses `pod_resend` with `reason`; customs duties/taxes per destination are **accountant-pending** (no DDP/IOSS rules invented).
- **Money:** resend cost = cost line (brand) or charge via new receivable (customer); never editing `payments`.

## Lot split

| Lot | Scope | Tests (minimum) |
|---|---|---|
| L60 | T5.1 + T5.2 | SQL: link needs acceptance, amount = accepted, re-quote invalidates; new art version clears approval, gate blocks; TS: schemas, gate codes. SQL tests like L49/L50 scripts |
| L61 | T5.3 | SQL: window per country, no custom, refund cap, forward-only; refund via mocked gateway; RLS/action denial |
| L62 | T5.4 | SQL: reason frozen, one live attempt, deterministic `-R{n}`, cost recorded, no payments row; reprint of delivered order |
| L63 | T5.5 + T5.6 | Evidence snapshot fields and PII minimization; submit idempotent (mock Stripe); exception cost bearer; one case outside pilot country |

All lots: typecheck, lint, check:consistency, Vitest; no live Stripe/Gelato; DB migrations new files only.

## Pending by owner / jurist / accountant

- Withdrawal window, return cost and custom-goods exception per country (D14, D35).
- Reprint hub and customs/duties handling (Gelato `[confirmar]` + accountant).
- Complaints book per country; support reply templates per language.
- Fiscal treatment of reprint cost, dispute loss and refunds: accountant.

## Open questions for owner

1. Confirm D10 (full payment on acceptance, no deposit), D14, D15, D35 as adopted.
2. Which pilot country windows apply to authorial returns, and who pays return shipping by default?
3. Customer proof for reprint: photo required always, or team discretion?
4. Dispute submission: manual by team in Stripe at first, or in-app submit (L63)?
5. Allow custom orders to countries without a confirmed exception, or block them?
6. Module and action names for returns/reprint/dispute (and which roles, DI-10).
