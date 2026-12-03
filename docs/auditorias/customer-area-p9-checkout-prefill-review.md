# P9 checkout prefill: independent review

Scope: uncommitted `checkout-prefill.ts` and its test, `checkout-form.tsx`, `checkout.tsx` and the `checkoutAddresses` block in `shop-texts.ts`. Review only: no code was changed and nothing was run in a browser. Server paths were read in the source files, not executed.

**Verdict: no blocking findings. Ship after the two Medium items are decided and the browser checklist passes.**

## Verification

1. **Client-side prefill only: confirmed.** The files changed against HEAD are `checkout-form.tsx` (+41), `checkout.tsx` (+11), `shop-texts.ts` (the `checkoutAddresses` block, label and manual, in each locale; the rest of that diff is other work) and the new `checkout-prefill*.ts`.
   - `checkout.functions.ts`, `checkout-types.ts` and the checkout, payment, webhook, price, shipping and tax code have no diff.
   - The only SQL files showing in git are the untracked P-series customer-area migrations (favorites, reorder, addresses, export, custom orders). None touches checkout.
   - `prefillValuesOf` (`checkout-prefill.ts:12-19`) copies only name, line1, line2, postalCode, city and region. No id, label, version or country is copied (the test at `.test.ts:36` covers this).
   - Submit still goes through `buildInput` and `startCheckout` (`checkout-form.tsx:176`, `checkout.tsx:105`). The server still runs `shop_checkout_begin`, `checkout_ship_to_invalid` and the market/country guard (`20270105000050_shop_checkout_guard.sql:40`) unchanged.
2. **Guest and failure behaviour: confirmed, with one small cost (L1).**
   - `prefillLoad` turns a refused outcome and a thrown error into `[]` (`checkout-prefill.ts:27-36`).
   - `retry: false`, and `saved.data ?? []` is used while loading.
   - `saved` is not part of `pending`, `failed` or `ready` (`checkout.tsx:62-64`), so the route's loading and error state is unaffected.
   - The picker renders only when there is at least one candidate (`checkout-form.tsx:234`), so guests see no new UI.
   - With no cookie, `runListAccountAddresses` returns before the rate limiter and before the RPC (`account-addresses.ts:91`).
3. **Data leakage: confirmed.**
   - No address data goes into URLs or storage. The only logging is the existing `logError` tag on rate limit or RPC failure, which carries no address.
   - Query key `[AccountAddresses, "checkout"]` has `gcTime: 0`, so it is dropped when the page unmounts.
   - Sign-out calls `removeQueries({queryKey:[AccountAddresses]})` (`account-nav.tsx:45`), which prefix-matches this key.
   - Cross-origin: `ipHashOf` returns null when the request is not same-origin, so the call is refused (`account-addresses.functions.ts:35-38`). The account cookie also needs a same-site context.
   - Rate limit: the read scope `acct-addr` (240 per IP per hour) is separate from the checkout scope, so exhausting it cannot lock out checkout. Failure only means no prefill.
4. **Country and contact fields: confirmed.** Candidates are filtered by the cart country (`checkout-prefill.ts:21-25`). The form's country field is fixed to the cart country (`checkout-form.tsx:176`, via `buildInput` with `country`). The saved country is never submitted, and the server revalidates against the market. Email and phone are never touched by `prefillValuesOf`.
5. **Form state: confirmed, with a UX gap (M2).** `pickAddress` merges into `values`, so submitted values equal the visible fields. The label is associated with the select (`htmlFor` and `id`). The select is native, so keyboard use is native.
6. **Past orders: confirmed.** The order stores `ship_to` as a jsonb snapshot built from the submitted form. No saved-address id is sent (checked in the `checkout-form.tsx` diff and the payload type), so editing or deleting a saved address cannot change past orders.

## Findings

**Medium**
- **M1. The picker appears after the form is ready, with no reserved space.** `ready` does not wait for `saved` (`checkout.tsx:64`). The select appears when the query resolves and pushes the fields down. If the buyer is already typing, the layout jumps. Nothing announces the new control.
  - Fix: render a reserved slot, or accept the shift and keep the picker above all fields as it is now. Optionally add `aria-live="polite"` on a wrapper.
- **M2. The select keeps showing the address title after the buyer edits the fields** (`checkout-form.tsx:152-158`, `pickedAddress` is never reset). The control then claims "saved address X" while the values differ. This is cosmetic, because the submitted values are the visible ones, but it is misleading.
  - Fix: reset `pickedAddress` to `""` on any field edit.

**Low**
- **L1. Every guest checkout view makes one extra POST that always returns refused** (`checkout.tsx:56-62`). The cost is small and it does not block render. If this is unwanted, gate the query on the existing `AccountSession` query (`signedIn`).
- **L2. Picking an address overwrites the contact `name` field** (`checkout-prefill.ts:13`). `name` feeds both `shipTo.name` and `customer.name` (`checkout-form.tsx:80-82`). This is acceptable, but confirm it is intended.
- **L3. The prefill is never re-fetched on sign-in or sign-out in another tab.** `refetchOnWindowFocus: false` and `gcTime: 0` mean the data is stale until the route remounts. A stale picker after remote sign-out can only fill the form, and the server still validates.
- **L4. Choosing "Escrever outra morada" does not clear the fields.** This is acceptable but may surprise the buyer.
- **L5. Test gap.** There is no component test of `pickAddress`. The pure helpers are covered, including `checkoutShipToSchema` acceptance. The project has no runner decision for component tests, so confirm in the browser.

## Browser checklist
1. Signed out, cart with items: checkout renders identically to before, with no picker, no error and no visible delay. In the network tab, one `listAccountAddresses` POST returns the refused outcome.
2. Signed in with 0 saved addresses: no picker.
3. Signed in with saved addresses in other countries only: no picker.
4. Signed in with matching addresses: pick one and check that fields fill and errors clear. Email and phone stay untouched. Edit a field, then submit, and confirm the Stripe session and the order `ship_to` match what is on screen.
5. Switch the select back to manual: confirm the behaviour is acceptable (L4).
6. Force the address function to fail (offline or blocked request): the form still works and no error is shown.
7. Sign out from the account menu, then open checkout: no cached addresses. Check React Query devtools to confirm the key is dropped.
8. Pick an address, edit it on the account page in another tab, then submit: the order keeps what was submitted.
9. Keyboard: Tab to the select, change the option with the arrow keys, and check that focus stays put and the screen reader reads the label.
10. Browser autofill still works on the address fields after prefill.
