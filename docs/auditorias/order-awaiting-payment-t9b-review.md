# T9b review: shop pages for awaiting-payment orders

Verdict: **approve with changes** (no blocker; 2 medium, rest low). Read-only static review of the working tree; the shop-side files were mostly already in c8bd37f, the uncommitted delta is the `checkout` param plumbing (thanks route, `use-checkout-return`, `checkout-return`), `pay-redirect` refactor and import cleanup in `order-detail.tsx`.

## Verified OK
- Status always from server: `useCheckoutReturn` sends only the uuid from `validateSearch` to `getCheckoutStatus`; the server (`runCheckoutStatus`) requires the account cookie, so the URL carries no status and no `public_code` (`thanks.tsx`, `checkout.ts:211`, `checkout-resume.test.ts:89`).
- `checkout` param: non-string or non-uuid becomes `{}`, so `requestedId === null`, query disabled, generic copy (`use-checkout-return.ts:26,47`). Server schema also `z.string().uuid()`.
- Poll: 3 s interval, stops after 60 s (`shouldKeepPolling`), on terminal phase, on error without data; one `setTimeout` cleared on cleanup; `gcTime: 0`; React Query stops on unmount and does not poll in background tabs. No runaway timers.
- Redirect: `payTargetOf` allows only `https://checkout.stripe.com` (`pay-redirect.ts:20-27`), anything else becomes Restart; double-click guarded by `running` ref plus `disabled`/`aria-busy`; errors go to `AccountMessage`.
- Flag-off: `thanks` without the param makes no status call (fewer calls than before); detail 404 costs one extra `getUnpaidOrder` call; list adds one `listUnpaidOrders` call (failure is silent). No other path changed.
- Texts: pt/en/es have `thanks` and `unpaid` blocks in parallel (`shop-texts.ts` 1390/1428, 2473/2511, 3546/3584). No code comments found. Query keys are in `QueryKey`. No cross-space imports; `order-detail-parts` is imported by `order-detail` and `unpaid-order-detail`, and neither is imported back (no cycle).
- PII: only the owner's session can read order, address name, items; the `thanks` page shows only the order code.

## Findings
### Medium
1. **Detail lead has a dangling label.** `unpaid-order-detail.tsx` builds `` `${placedOn(...)} | ${copy.codeLabel}` ``, which renders "Feita em X | Código da encomenda" with no value (the code is already the heading). Fix: use the same `orderNumber(code)` pattern as `order-detail.tsx:151` or drop the suffix; move the `|` separator to a constant.
2. **Pay button stuck after Stripe "back".** `pay-now-button.tsx:41-48` leaves `busy=true` and `running.current=true` after `location.assign`. With bfcache (browser Back from Stripe) the page returns disabled with the spinner and the account list/detail are stale (`gcTime: 0` but no refetch). Fix: reset state on `pageshow` with `event.persisted`, or invalidate `AccountUnpaidOrder(s)` there. Same pattern exists in `checkout-form.tsx`.

### Low
3. `unpaid-order-detail.tsx`: if `paidCode === number`, the effect never navigates and the page shows `paidRedirect` forever. Treat as not found or reload `AccountOrder`.
4. `PayNowButton` Thanks target (`url === null`, already paid) goes to `/thanks` without `?checkout=`, so the page shows generic copy instead of "paid". Pass the id.
5. `aria-live="polite"` wraps the whole status card including the pay button and its error (`unpaid-order-detail.tsx`); scope it to the badge/hint text. `AccountMessage` already announces errors.
6. Row item strip (`unpaid-order-row.tsx`, `overflow-x-auto`) is a scrollable region without keyboard access; add `tabIndex={0}` plus a label, or wrap instead of scroll (360 px).
7. "Pay now" and "View details" in the row link to the same URL; the first is redundant for screen readers (still labelled). Acceptable, consider a single CTA.
8. `checkout-return.tsx`: `findByCheckout` only searches the first `UNPAID_ORDERS_PAGE_MAX` items; the order link is silently absent beyond that. Also a first status error shows Unavailable with no retry.
9. `checkout-form.tsx:197` duplicates `isStripeUrl` instead of reusing `isStripeCheckoutUrl`. Pre-existing; unify.
10. `${copy.codeLabel}: ` in `checkout-return.tsx` and `{texts.shipTo}: ` in the detail are loose punctuation; use a text function.

## Validation
`tsc --noEmit` and `eslint --max-warnings 0` on the shop files produced no output (clean); vitest on the 3 new test files: 17 passed. No browser run.
