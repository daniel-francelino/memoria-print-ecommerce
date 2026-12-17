# UI plan: order awaiting payment

Audience: architect, developer, design-review. Status: proposal. UI only; SQL/state machine are the architect's (see `docs/espacos/shop-order-before-payment.md`, Decisions 1-5).

## Premises (from the doc)

- Unpaid order: `number` null, `public_code` (`MP-XXXX-XXXX`) is the only reference. States: `awaiting_payment`, `expired`, `failed`, `review` (late payment). Paid by webhook only; the browser return never confirms.
- TTL = `checkout_ttl_minutes`; resume on the same order; "pay again" only when the Stripe session is expired/canceled; under 31 min left, restart.
- No new colors/tokens. Reuse `PaymentNotice`, `ShopError/ShopLoading`, `AccountEmptyState`, `OrderTimeline`, `StatusBadge`, `ListFilters`. Shop copy: pt-PT in `src/lib/site/shop/shop-texts.ts` (new keys, all locales present). ERP copy: pt-BR.

## Evidence (current)

- `thanks.tsx` shows a static `PaymentNotice` (no order data, no state). `track.tsx` + `tracking-order-view.tsx` show `order.code` + timeline; `trackingStatusLabel` falls back to `statusFallback` for unknown status.
- `account/order-row.tsx`, `order-detail.tsx` link by `order.code`; reorder/cancel buttons exist.
- ERP: `order-status-badge.tsx` maps `OrderStatus` (Draft..Cancelled) to icon+tone; `orders/index.tsx` uses `orderTabs` + `ListFilters` and row actions gated by `Action.Orders.*`.

## Shop screens (pt-PT)

| Screen | Target layout | States | Acceptance |
|---|---|---|---|
| Checkout submit (`checkout.tsx`, `checkout-submit.tsx`) | Unchanged layout. Button busy state "A preparar o pagamento" until redirect. Total, shipping, estimate and terms stay visible before the button. | loading (busy, focus returned via `use-busy-focus-return`), error (inline `AccountMessage`, cart kept, retry), already-open order (resume, no duplicate) | Double click creates one order; failure keeps the form data; no price from the client is trusted |
| Return page (`thanks.tsx`) | Reads the order by `public_code` (query param). `PaymentNotice` variant by server state, never by the URL: `paid` = thanks + code; `awaiting_payment`/`processing` = "A confirmar o pagamento" + code + polling (every few s, max ~2 min, then "Enviaremos email quando confirmar" + link to order page); `failed` = problem + pay-again CTA; `expired` = restart CTA; `review` = "Recebemos o pagamento, estamos a confirmar a encomenda" + support link | loading skeleton, not found (generic), network error with retry | Never says "paid" before the server says paid; code shown with copy-friendly text; `role=status` announcement on change; no color-only state (icon + text) |
| Awaiting-payment order page (new route or reuse `track` / account detail with a pay block) | Order summary (lines, total, shipping, estimate, terms link), code `MP-XXXX-XXXX` as heading, status line, primary CTA "Pagar agora" (creates/continues the Stripe session), secondary "Cancelar encomenda" only if allowed. Countdown text "Reservado até HH:mm" must NOT imply stock hold (Decision 2): use "Pode pagar até HH:mm". | awaiting (CTA), restart needed (<31 min left: CTA "Recomeçar pagamento"), expired (no pay CTA, link to rebuild bag via reorder), failed (CTA retry), paid-late (becomes review/paid copy, CTA removed), error | CTA disabled while busy; only one session payable; lines/totals read-only; 360px: CTA full width, 44px target |
| Tracking by code (`track.tsx`, `track-form.tsx`, `tracking-order-view.tsx`) | Same view; add timeline step "Pagamento" before production. For `awaiting_payment` show status + "Pagar agora" only if the visitor proved the email (same proof as today; the code alone must not allow paying someone else's order, open question) | not found, awaiting, expired, failed, review, paid | `trackingStatusLabel` gets keys for the new statuses (no fallback text); heading uses code, never `number` |
| Account list (`orders-list.tsx`, `order-row.tsx`) | Awaiting orders appear in the list with a badge "A aguardar pagamento" + "Pagar" link; `expired`/`failed` collapse under the same list with muted badge and no reorder/cancel. Row title uses `code` when `number` is null. | empty (unchanged), loading, load error (`account_orders_load_failed`) | Reorder/cancel hidden for unpaid; no unpaid order counted in any "total spent"/summary |
| Account detail (`order-detail.tsx`, `order-receipt.tsx`, `order-invoices.tsx`) | Same as awaiting page block at the top; receipt and invoices hidden until paid | same as above | No receipt/invoice link before paid; code in title |

Emails (copy only): confirmation after paid; "pay again" link by `public_code`. Status never by color alone.

## ERP screens (pt-BR)

| Screen | Target | States | Acceptance |
|---|---|---|---|
| New list "Aguardando pagamento" (`orders/awaiting.tsx` or tab in `orders/index.tsx`; tab preferred if `orderTabs` stays separable, else new route + nav item) | Table with columns: code (`MP-...`), customer, total, created at, expires at, state badge. Filters: state (aguardando, expirada, falhou, em revisão), date range, search by code/email. Row opens detail. Not mixed with `draft` tab. | loading (table skeleton), empty ("Nenhuma encomenda aguardando pagamento"), error (retry) | Gate: new action `Action.Orders.*` view for this list (not auto-granted); users without it see no tab/nav and the route redirects like other gated routes |
| Status badge (`order-status-badge.tsx`) | Add `AwaitingPayment` (icon clock, tone warning), `Expired` (neutral), `Failed` (negative), `Review` (info, label "Pagamento em revisão"). Label always text + icon. | n/a | `check:consistency` enum parity with SQL; `Record<OrderStatus,...>` stays exhaustive |
| Order detail unpaid (`orders/$orderId.tsx`, `order-editor.tsx`, `order-status-actions.tsx`) | Read-only: lines, totals and address locked; banner (Alert) "Ainda não paga: não entra em faturamento, produção nem relatórios"; shows code and "Número: gerado no pagamento"; hide: confirm, send to POD, invoice, receive payment, return/refund panels; keep chat/history. `review` shows the late-payment exception with the existing exceptions panel and a resolve action. | loading, not found, version conflict | Every hidden action stays gated by the same `Action.*` plus state; no edit while unpaid; POD send queue never lists it |
| Must NOT show unpaid (UI side) | Dashboard KPIs and stale-draft alert, reports, calendar, costs margin, fairs, customer lifetime value, shop analytics `paid_orders`, POD send queue, invoice queue, orders default list/tabs counts, media/orders. UI shows only what the API returns; add a visible count badge for the awaiting list only. | n/a | Design-review: create an unpaid order, confirm absence on each page above; counts match |

## Cross-cutting

- Accessibility: status changes announced via `role=status`; visible focus on CTA; labels on filters; contrast 4.5:1 with existing tokens; `prefers-reduced-motion` for polling spinners; works at 360px (tables become cards on mobile as the existing orders list does).
- Preserved behavior: Stripe webhook is the only payment truth; permission gates untouched; client prices display only.

## Steps (UI, after architect migration)

1. Types/enums + status badge + shop-texts keys (low risk; no visible change).
2. ERP awaiting list + gate + detail read-only (medium).
3. Account list/detail badges and pay CTA, hide reorder/cancel/receipt (medium).
4. Return page with server state + polling, awaiting-payment page, tracking timeline step (high; money flow, needs review).
5. design-review at 360/768/1280 with test-mode Stripe.

## Open questions

- Who may pay by `public_code` in tracking: needs email proof or login? (security)
- Polling window and copy on return when the webhook is late.
- Separate route vs tab for the ERP list; which role gets the new action.
- Do `expired`/`failed` orders show in the customer account indefinitely or only N days (RGPD retention)?
