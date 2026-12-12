# Live shipping quote, phase 1: independent review

Scope: `src/lib/site/shop/shipping-quote{,-types,.functions,-provider.server}.ts`, `shipping-quote.test.ts`, POD layer `src/lib/shared/pod/{gelato,fake}`, `docs/gelato/gelato-orders-api.md` section 5. SQL migration out of scope. Read-only review, no API called. Files were still moving; line numbers are as read.

**Verdict: Ready with adjustments.** No money-loss or spoofing blocker in the TS layer. One likely functional blocker against the real Gelato contract (B1) and it is invisible to the current tests.

## Verified (against code and `docs/gelato/gelato-orders-api.md`)

- Server builds the request from its own cart: `productUid`/`quantity` come from the `ShopLiveQuoteContext` RPC (`shipping-quote.ts:159-187`); the browser sends only country and address fields. Test "builds the provider request from the server cart" covers it.
- Endpoint `/v4/orders:quote`, `allowMultipleQuotes`, `recipient`, `products[].itemReferenceId/productUid/quantity`, `currency`, response `quotes[].itemReferenceIds/shipmentMethods/products` match doc section 5 (`mapping.ts:84-97`, `schemas.ts:54-69`).
- Currency: provider throws on any method whose currency differs (`mapping.ts:122-124`); `selectLiveOptions` filters again (`shipping-quote.ts:101`). Integer cents enforced (`isCents`). Free shipping (0) allowed.
- Single-quote-covers-cart: by `itemReferenceIds` against `item-N`, or one group when ids are absent (`shipping-quote.ts:82-88`). Partial quotes rejected with `NoSingleQuote`.
- Sort price asc, ETA max asc (null last), method asc; dedupe per method; cap 3 (`:55-65`, `:114-128`); re-sorted after the DB round trip (`:232-234`).
- Controls: same-origin, client IP, cart token required, two rate limits (IP 20/min, cart 8/min) (`functions.ts:26-35`), consistent with `cart.functions.ts`/`checkout.functions.ts`. Key only server side (`provider-server.ts:7-10`). Provider errors never reach the client: only fixed reason codes, `fail()` maps to a fixed fallback (`dbErrorMessage` returns a catalogue message or fallback, no raw text). `quoteRef` is not returned to the browser (test asserts it). Method name is sanitised (`nameOf`). Logs carry only a tag, no PII.
- PII to Gelato is minimal: no name, email or phone are sent, only country plus optional postcode/city/line1/state.
- Timeout: outer 6 s race plus provider `AbortController` at the same 6 s; `quote()` uses `request`, not the retrying path, so no retries stretch the budget.

## Blocking

**B1. Quote recipient is probably rejected by Gelato (`[confirmar]`, high probability).** Doc section 5 says `recipient` has the same fields and rules as `ShippingAddressObject`, where `firstName`, `lastName`, `addressLine1`, `city`, `postCode`, `country` and `email` are required (doc lines 207-223). The code sends none of name/email and only optional address parts (`shipping-quote.ts:179-185`, `mapping.ts:66-80`), and the flag `GelatoUnconfirmed.QuoteRequiresFullRecipient = false` (`unconfirmed.ts:11`) is an unverified assumption. Effect: if Gelato answers 400/422, every live quote ends as `provider_unavailable`, and the fake provider-based tests cannot detect it. Fix: before enabling any market, run one owner-authorised sandbox call (country only, partial, full). If country-only is rejected, either (a) require postal/city/line1 in the schema and send neutral placeholders for name/email constants (not user PII; fix the placeholder in `mapping.ts` and unit-test it), or (b) keep the market `disabled`. Keep `QuoteRequiresFullRecipient` as the single switch and add a mapping test for the true branch.

## Important

**I1. Input limits do not match Gelato limits (`schemas`/`types.ts:245-251`).** Gelato: `addressLine1` max 35, `city` max 30, `postCode` max 15, `state` max 35 (doc 213-220). Ours: line1 120, city 120, postal 20, region 80. Valid-looking longer input yields a provider 4xx that is reported as "provider unavailable" instead of an `invalid` field error. Fix: align maxima (or clamp), return `invalid` with `fields` for violations. `state` is a code and required for US/CA/AU (doc 220); region free text up to 80 will not match. [Gelato rule verified in docs; behaviour on overflow `[confirmar]`.]

**I2. No reuse of a recent quote before calling Gelato.** Each call hits Gelato (cost, latency, 429 risk). Limits are per IP and per cart only; carts and IPs are cheap to multiply. Fix: have `ShopLiveQuoteContext` (or a lookup RPC) return an unexpired recorded quote for the same `cart_hash`+country+postal and short-circuit; also covers double clicks and parallel tabs. Gelato rate limits and latency are `[confirmar]`.

**I3. All live quotes are `Unconfirmed` yet shown as final.** `mapQuoteResponse` marks every quote `Unconfirmed` while `QuoteContract=false` (`mapping.ts:112,140`), and `selectLiveOptions` ignores `confidence` and `unconfirmedReasons`. Unverified: whether `products[].price` is a line total or a unit price (summed unchanged at `mapping.ts:117`, so a wrong assumption inflates or deflates `itemsCents`), whether price is net or gross, quote validity. Fix: the market stays `disabled` until the sandbox check; at least test line total vs unit with quantity 2; document the assumption next to the sum.

**I4. Group counting can accept a partial quote.** When `itemReferenceIds` is absent, the rule is `groups === 1`, but `groups` counts only groups that produced at least one priced method (`mapping.ts:120-121` skips methods without uid; groups with none vanish; `shipping-quote.ts:98` counts from the remaining quotes). A dropped second group could let a single quote that covers only part of the cart pass. Fix: when `itemReferenceIds` is missing, require it, or have the mapper expose the real group count (or reject the response when any group has no usable method). Doc lists `itemReferenceIds` on QuoteObject, so requiring it is consistent.

**I5. Cart changing during the call.** Context and record use `cartHash` from the first RPC; the record RPC must reject when the cart changed or `p_token_hash` no longer matches (SQL, out of scope; please confirm in the migration review). The TS layer already forwards the hash.

## Minor

- M1. Provider failure details are lost: `logError(LOG_TAG, "provider_failed")` drops `PodError.code/status` (`shipping-quote.ts:193`). Log `error.code`/`status` (not PII) to tell 401 (key) from 422 (payload) from 5xx. RPC exceptions at `:163,:219` are not logged at all.
- M2. Optional fields use `min(1)`; an empty string from a form fails the whole call (`types.ts:274-280`). Prefer transform empty to `undefined`, or ensure the client omits them.
- M3. `hasControl` misses C1 controls (0x80-0x9F) and bidi/zero-width characters, and is duplicated in `shipping-quote.ts:67` and `types.ts:269`. Export one helper.
- M4. Country is regex-only (`^[A-Za-z]{2}$`); validity against enabled markets relies on the SQL context (`disabled`). Fine, but say so in a test (unknown country gives `disabled`, no provider call).
- M5. `p_postal` is stored in the quote record: PII-adjacent, define retention (a 15 min TTL row should be purged).
- M6. Cap of 3 after price sort may hide the fastest method when cheap options are many. Product decision (see `shop-shipping-methods.md`), flag only.
- M7. Outer `withTimeout` and the provider timeout are both 6 s; the outer one can win first and the fetch continues until its own abort. Harmless, but set the provider to slightly less than the outer budget.

## Test quality

Tests are logically sound and the `runShippingQuote` cases (disabled, blocked, malformed DB output, DB throw, slow provider, no single quote) are good. Gaps:

1. Everything goes through the fake, so the real Gelato payload and response shape (B1, I3, I4) are not exercised by this suite. Add `runShippingQuote` tests using the real `createGelatoPodProvider` with an injected `fetch` (config already supports `fetch`/`now`) with: country-only rejection 422, unit vs line price with quantity 2, response without `itemReferenceIds`, second group with no uid, USD method in an EUR request.
2. No test for the server function layer (`getShippingQuote`): no cart token, bad origin, rate limit exceeded, validator rejects control chars and bad country, no key configured (`PodErrorCode.Auth` path in `provider-server.ts`).
3. No assertion that the Gelato request body has no name/email/PII beyond the allowed fields, nor that `p_options` never contains values from the browser.
4. Not covered: zero-cent shipping, ETA null in the stored view, two methods tied on every key (stable by uid), `groupIndex` multiple with superset ids, lowercase country in input (transform uppercase), and a cart hash mismatch when the DB rejects the record (`unavailable` handled as `NoOptions`, which hides a stale-cart cause; consider a distinct reason).
5. "Sorts and caps" test is a real check (the expected order `e,c,a` proves tie-break), not a false positive. The "keeps the cheapest quote per method" test relies on the same groupIndex semantics and is fine.

## Open questions (product/ops)

- Placeholder recipient identity for quotes if Gelato needs name/email before address is complete: acceptable to send constants?
- Whether VAT is in Gelato `price` (accountant, pending).
- Cap of 3 and sort rule: cheapest-first only, or always include fastest?
- Retention of postal code in the quote record.

## Recommended order for the developer

1. B1 sandbox check (owner-authorised) and the `QuoteRequiresFullRecipient` decision, then keep markets disabled until done.
2. I1 limits and `invalid` result; I4 mapper group count; M1 logging.
3. I2 cache lookup (with SQL owner); real-provider tests (Test quality 1-2).
