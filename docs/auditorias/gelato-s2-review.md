# Gelato S2 review (adapter hardening, no live calls)

Scope: working tree diff of `src/lib/shared/pod/**` and `src/lib/erp/pod/{send,resend}.ts` plus tests. Read-only. `npx vitest run src/lib/shared/pod src/lib/erp/pod`: 22 files, 253 tests passed (offline, injected fetch/fake). Typecheck, lint and DB cases were not run by this review.

## Verdict

- Code: **Pronto com ajustes. No blocking code defect.** While `GelatoUnconfirmed.SearchReferenceFilter` is `false`, no path reaches `none_confirmed`, so no `miss`, no resend and no duplicate order from a lookup.
- Flags and live calls: **blocked** until the portal items below are confirmed. Do not set `SearchReferenceFilter = true`, and do not use the v4 quote path for margin decisions, before that.

## Checks requested

1. Tri-state: OK. `gelato-provider.server.ts:153-173` returns `found` only on an exact `orderReferenceId` match. Without the filter flag it returns `inconclusive` (also for an empty list). With the flag on, an empty list is the only path to `none_confirmed`. Errors, 429/5xx, timeouts, malformed bodies and 404 all throw `PodError` (`request`, `:75-100`; 404 via `errors.ts:40`). `send.ts:177-196` maps a throw to `unconfirmed()`, and `resend.ts:77-82` maps any non-`found`/non-`none_confirmed` result to `ResendSearchFailed`. `miss` is recorded only when `kind === none_confirmed && final` (`send.ts:186`).
2. Determinism and exactly-once: OK. The reference is built in SQL (`20270120000100_pod_resend.sql:189`, `<number>` or `<number>-R<n>`) with a trigger check (`:260`). The adapter passes it through unchanged. `createOrder` is never retried (`request`, not `idempotentRequest`). Every non-4xx failure returns `unknown_outcome`, which `send.ts:147` sends to `resolve(final=false)` and so never to a miss or a second create. Resume does not call `createOrder` (`send.ts:115`). Tests: `send.test.ts:143,191,215,236,268`.
3. MultipleOrders: no auto-pick (it throws), and the provider does not retry it (`retryable=false`). It ends `unconfirmed` and is re-polled every sweep. See M1.
4. `[confirmar]` marking: partial. See M2.
5. Fail closed and no leaks: OK. A missing key gives `NotConfigured` (`provider-factory.server.ts`), and `send.ts:119-122` gives retry or unknown. `PodError` carries only code and status. Logs carry only error codes and the reference. Tests inject `fetch`; no test builds a provider without it.
6. Fake parity: partial. See M3.
7. Test-plan coverage: see the table below.
8. State and attempts: the SQL `pod_send_record` (unchanged by S2) rejects non-`submitting` states with `pod_state_invalid`, handles a late submit explicitly (`:255`), and uses `version`. No regression found. `unknown` never moves state, and `miss` is unreachable while the flag is off.

## Findings

### Medium

**M1. Split orders are neither surfaced nor stopped.** `send.ts:181-184` turns `multiple_orders` into a generic `unconfirmed`. `resend.ts:57-59` turns it into `ResendSearchFailed`. The resume job (`send-sweep.ts`) re-searches the same order every sweep indefinitely, with up to 3 retries per search. The only operator signal is a `logError` after 60 minutes. Plan S2-05 and H4 require an exception and a visible reason, and neither exists. Fix: a distinct blocker or outcome for `multiple_orders`, an exception row, and exclusion from the stuck-list until an operator acts.

**M2. `[confirmar]` is only partly encoded.** `unconfirmed.ts` marks the search filter and the full-recipient requirement only. `GELATO_QUOTE_PATH = "/v4/orders:quote"` (`endpoints.ts:4`) is a plain constant with no unconfirmed marker, and `GELATO_ORDER_SEARCH_PATH` and `GELATO_ORDER_CANCEL_PATH` are the same. The quote body in `mapping.ts:47-59` (`products`, `allowMultipleQuotes`, `recipient.postCode`) is still the v3 shape under a v4 path, and nothing says it was verified. `buildQuoteRecipient` sends a country-level recipient while `QuoteRequiresFullRecipient` is `false` (`mapping.ts:31-45`). `PodQuote` has no field saying the price is unconfirmed or country-level. Plan S2-09 (`files`, not `fileUrl`) is not applicable to the current quote body and is not tested. Risk: a quote price from an unverified path or recipient feeds the margin gate as if it were confirmed. Fix: add a quote-contract flag (path, body, recipient) to `GelatoUnconfirmed` and carry it in `PodQuote.details`, or refuse to refresh quotes in production until confirmed. The portal is the source of truth. This review did not verify any Gelato doc.

**M3. Fake is more permissive than the real adapter.** The default fake returns `none_confirmed` for an unknown reference (`fake/index.ts:118`). The real adapter can never do that today. Tests that go through `miss` and the failed path (`send.test.ts:208,255`) therefore exercise a path production cannot reach. The fake also has no `multiple_orders`, no 429 on search and no draft/canceled-in-search case. There is no shared contract suite (S2-14 missing). Fix: run one parametrized suite over the fake and the real adapter with injected fetch. Make the fake default `inconclusive` unless it is created with an explicit "filter confirmed" option.

**M4. Pre-network validation failure after the write-ahead.** `create()` records `calling` (`send.ts:130`) before `createOrder`, and `assertValidOrderInput` can throw `InvalidRequest` before any request (`gelato-provider.server.ts:133`). That ends in `fail()` (`send.ts:140`) with `create_called` set. Recovery then needs a resend, which needs a `none_confirmed` search, which is impossible while the filter is unconfirmed. The same applies to any definite 4xx (bad file, address): the attempt is dead until the filter is confirmed. Not a money risk, but a liveness risk. Fix: validate the input before the `calling` record, or record `retry` for pre-network validation errors.

**M5. A 409 on create counts as a definite failure.** `podErrorFromStatus` maps every other 4xx to `InvalidRequest` (`errors.ts:38-45`), and `CREATE_DEFINITE_FAILURES` includes it (`gelato-provider.server.ts:62`). If Gelato answers 409 or 422 for a duplicate `orderReferenceId`, the order exists but the attempt is recorded as `failed`. A later resend is only safe because the search would find it once the filter is confirmed. Fix: treat 409 (and any 4xx not confirmed as "rejected, nothing created") as `unknown_outcome`. Confirm the duplicate-reference response in the portal.

### Low

- **L1.** The timeout covers only the fetch headers, because `clearTimeout` runs in `finally` before `response.text()` (`gelato-provider.server.ts:92,96`). A stalled body can hang a create or a search until the job lease expires. Fix: keep the timer until the body is read.
- **L2.** A Gelato-canceled or failed order found by reference gives `ResendFound` forever (`resend.ts`, `ResendFound` branch), so a canceled order cannot be resent under a new `-R` reference without a DB intervention. Product decision needed (relates to S2-13 and S4).
- **L3.** `found` with status `unknown` (for example a draft) is recorded as `submitted` (`send.ts:47-55`). Status vocabulary is S4 scope. Note it so it is not treated as "in production".
- **L4.** The stuck-list rescans `unknown` rows every 5 minutes with no ceiling while the filter is unconfirmed. This is correct for safety but needs an operator-visible "needs reconciliation" state, not only a log line.

## Test-plan coverage (S2-01..S2-15)

| ID | Status |
|---|---|
| S2-01 | Covered: `gelato.test.ts:189`, `send.test.ts:215`, `resend.test.ts` (inconclusive blocks) |
| S2-02 | Covered: `gelato.test.ts:183` |
| S2-03 | Not implemented. The `getOrder` 404 path is deliberately absent, so `none_confirmed` only exists behind the flag. Update the plan or add the path. |
| S2-04 | Partial. `send.test.ts:143,268` use the fake `create_lost_response`; no Gelato-adapter timeout-then-found with a createOrder call count |
| S2-05 | Partial: typed error and no auto-pick tested (`gelato.test.ts:213`, `send.test.ts:236`, `resend.test.ts`); exception and operator visibility missing (M1) |
| S2-06 | Covered for send and resend. `send-sweep`/`submit` unchanged and only fixture-updated. |
| S2-07 | Existing (`quote-refresh.test.ts:48`, `send.test.ts:422`); no explicit "zero network calls" assertion |
| S2-08 | Missing in TS. The reference is SQL-derived; the adapter pass-through is tested (`gelato.test.ts:141`) |
| S2-09 | Partial. v4 path asserted (`gelato.test.ts:233`); `files` not applicable; no `[confirmar]` marker (M2) |
| S2-10 | Partial. Full recipient built (`mapping.test.ts:49`); the missing-field validation error is gated off |
| S2-11 | Partial. The adapter surfaces 429 (`gelato.test.ts:221`) and `classifyPodFailure` flags `rateLimited`; no batch-stop test in this slice |
| S2-12 | Covered: `gelato.test.ts:156-168` (5xx, network, malformed, 429; one fetch call) |
| S2-13 | Partial. Canceled covered in `send.test.ts:303`; draft not covered |
| S2-14 | Missing (M3) |
| S2-15 | Pending DB, not claimed |

Not independently re-run here: typecheck, lint, `check:consistency`, `format:check`.

## Confirm in the Gelato portal before flipping flags (do not guess)

1. Order search: the body field that filters by `orderReferenceId` (the adapter assumes `orderReferenceIds` plus `limit`). Whether drafts, canceled and "pending payment" orders are included by default. Pagination and ordering. Only then may `SearchReferenceFilter` become `true`.
2. Response to a duplicate `orderReferenceId` on create: status code and body (M5). Whether Gelato enforces uniqueness per reference or per key.
3. Quote v4: exact path, request body (`products` vs `items`, `files`, recipient fields), response schema, validity window, and whether a full recipient is mandatory (`QuoteRequiresFullRecipient`).
4. Split orders: `connectedOrderIds` and how shipments and tracking are exposed (M1).
5. Create order: whether a draft `orderType` exists for the sandbox pass, and the cancel path and its states.
6. Rate-limit headers (`Retry-After`) for the 429 handling.

## S2b resolution (no live calls; no flag flipped)

- M1: `multiple_orders` on send, resume and resend calls `pod_send_split_flag` (migration `20270202003100`, not applied) to open one `provider_failed` exception with a fixed reason; resend returns blocker `resend_split_orders`. The resume sweep still re-searches (no SQL change to the stuck list): open item.
- M2: `GelatoUnconfirmed` gains `QuoteContract`, `CancelContract`, `DuplicateReferenceResponse`; `GelatoUnconfirmedEndpoint` lists the quote, search and cancel paths. `PodQuote` carries `confidence` and `unconfirmedReasons`; margin math untouched.
- M3: `src/lib/shared/pod/contract.test.ts` runs one suite over the fake and the Gelato adapter. The fake now returns `inconclusive` unless created with `searchFilterConfirmed: true`.
- M4: `validateOrderInput` runs before the `calling` write-ahead; failure records `retry` with `pod_input_invalid` (retried by the sweep, surfaced by the unsent alert).
- M5: 409 and 422 on create are `unknown_outcome`; 400 stays definite.
- L1: timer is cleared after the body is read. L2: a canceled or failed order found by reference still blocks resend (`resend_found`): product decision pending. L3: a found order with status unknown, draft or uploading is recorded as `submitted` (never accepted or in production), which keeps it from being resent; it is logged as `found_status_unverified`.
- S2-03: the adapter has no 404-to-`none_confirmed` path (`getOrder` 404 throws `not_found`); tested as such. S2-08: only the pass-through is testable in TS.
