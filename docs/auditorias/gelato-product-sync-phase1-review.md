# Gelato product sync, Phase 1: independent review

Scope: uncommitted working tree against `docs/espacos/gelato-product-sync-plan.md`. Static review only. No DB, no Gelato call, no build.

Validation: `npx vitest run src/lib/shared/pod src/lib/erp/pod src/lib/erp/catalog` exited 1. All 26 suites, including untouched ones, fail at load with `TypeError: Cannot read properties of undefined (reading 'config')` (vitest 5.1.2, a runner or environment fault, not an assertion). No test result from this review is evidence either way. Tests were read, not run. typecheck/lint not run here.

## Verdict

CHANGES REQUESTED. Core design is sound (validate before RPC, 404 blocks, outage saves draft, same-uid carry-over, forged snapshot stripped, print-file hash unaffected). Two majors must be fixed before merge.

## Major

### M1. Snapshot in `spec` makes any re-save reset the link and destinations; the UI does not warn

- `supabase/migrations/20261108000300_pricing_gates.sql:~232` (latest `pod_link_variant`): `v_reset := l.product_uid <> v_uid or l.spec is distinct from v_spec or ...`. `v_spec` now contains `provider_snapshot`.
- `src/lib/erp/pod/links.functions.ts` (linkVariantToPod) always stores a fresh snapshot when the provider answers; `src/lib/erp/pod/product-inspect.ts` `prepareLinkSpec`.
- `src/lib/erp/catalog/external-supply-view.ts:270` `specOrProductChanged` compares through `specToForm` and `normalizePrintSpec`, which drop unknown keys. The client therefore says "unchanged": no confirm dialog (`variant-pod-link-card.tsx:150-154`), but SQL sees a change.
- Consequences, with no form edit at all:
  - Every link that exists today has no snapshot. The first re-save adds one, so a verified link goes to `draft`, verified destinations go to `unverified`, and `verified_by/at` are cleared, silently.
  - If the variant has an active price, the RPC raises `price_active_exists` (user saw no warning).
  - Any change in the provider's data (counts, attributes) later has the same effect.
- Answer to the developer's doubt: yes, exclude the snapshot from the "spec changed" comparison. It is derived provider metadata, not an operator-authored spec. Resetting verification on it is a false positive.
- Minimal fix: new migration (never edit existing) redefining `pod_link_variant` with `v_reset := l.product_uid <> v_uid or (l.spec - 'provider_snapshot') is distinct from (v_spec - 'provider_snapshot') or l.status = 'retired'`; the later `price_active_exists` check uses the same `v_reset`, so it is fixed too. Run `npm run check:consistency`. Add a test for "re-save with only a snapshot change keeps status" (SQL level or a documented manual check). A TS-only mitigation (reuse the stored snapshot when uid and form spec are unchanged) does not cover legacy links with no snapshot, so the SQL change is needed.

### M2. The "saved without validation" warning is never shown

- `links.functions.ts` returns `{ ok, linkId, warning }`, but `variant-pod-link-card.tsx:176-188` (`persist`) ignores it. `action.run` shows the fixed toast "Vínculo registrado." (`grep warning` in the card matches only a tone map). The only trace is the static note `INSPECT_SAVE_VALIDATES_NOTE`, which says the opposite ("ao salvar, o produto é validado").
- Effect: on an API outage, an auth failure or an inactive provider, the operator is told the link was registered normally. This is the "API failure saves draft + warning" requirement, half delivered.
- Minimal fix: surface `result.warning` (toast or `InlineNote`) after a successful save. If `useServerAction` cannot pass through result fields, show the warning from the returned value in `persist`.

## Minor

- m1. `product-inspect.ts` `withSnapshot` and `POD_SPEC_MAX_CHARS = 3500`: the SQL limit is `octet_length(spec::text) <= 4000` on jsonb text, which adds a space after `:` and `,` and counts UTF-8 bytes. `JSON.stringify(...).length` counts UTF-16 units and no spacing. The 500 margin is fine for ASCII provider data, but non-ASCII attribute values or many attributes could pass the TS check and fail the CHECK constraint (generic "Não foi possível vincular"). Fix: measure bytes (`TextEncoder`) and add a spacing allowance, or lower the cap. Also the oversize snapshot is dropped silently with `warning: null`.
- m2. `variant-pod-link-card.tsx:~104` `inspected` is not cleared when `productUid` or `provider` changes, so the panel can show the title and attributes of a previously inspected uid next to a different input. Clear `inspected` in the uid and provider change handlers. Same stale risk in `variant-pod-destinations-card.tsx` after the link changes.
- m3. `variant-pod-destinations-card.tsx`: the manual two-letter country `TextField` fallback was removed. When `countries` is empty and nothing was inspected, the select is disabled with no way to add a destination. Also, a blocked country is disabled, so an operator cannot record it as `unavailable`, and when editing a destination whose country is outside the inspected lists the select shows blank. Keep the old fallback, or add the existing destination's country to the options.
- m4. `gelato/schemas.ts`: `dimensions: tolerant(z.record(measureSchema))` drops the whole dimensions object if any one entry (for example a future `weight` with a null `value`) is malformed, losing Width and Height. Prefer per-entry tolerance. Not a security issue; mm-only handling in `mapping.ts` `readDimensionMm` is correct.
- m5. `linkVariantToPod`: a malformed-uid 400 from Gelato is classified `Rejected` (not 404), so it saves as draft with the warning instead of blocking. Acceptable, but confirm against the live API at S0 (docs list no product-level 400/404 shape for a single uid).
- m6. `links.functions.ts`: the string "Não foi possível carregar o fornecedor de impressão." is duplicated inline in two handlers. Move it to a constant (project rule).

## Nit

- n1. `form-fields.tsx` `disabled={option.disabled ?? false}` can be `disabled={option.disabled}`.
- n2. `links.functions.ts` imports `PodProvider` type mid-file after local imports; ordering only.
- n3. `snapshotLines` prints raw attribute keys/values (English) in a pt UI; acceptable as provider data.

## Checked and OK

- Permissions: `inspectPodProduct` and `linkVariantToPod` both start with `requireActionServer(Action.Pod.Link)`. The RPC re-checks `has_action('pod.link')`. API key read only in `provider-factory.server.ts` (dynamic import). Failures go through constant messages (`podInspectMessages`); `logError` logs only `failure.name`. No provider body or key reaches the client.
- Spec/SQL: `pod_link_variant` only requires an object; `pod_print_spec_normalize`/`_hash` read named keys only, so the extra key does not change print-file hashes. Only the 4000-octet CHECK matters (m1). No later migration redefines the function except `20261108000300` (checked by grep).
- Forged snapshot: `stripSnapshot(data.spec)` in the handler and `withSnapshot` strips the base again. Carry-over only when `existing.productUid === productUid` (tested).
- Destinations: `deriveDestinations` = unique supported minus unsupported, sorted; `normalizeCountries` trims, uppercases, filters `^[A-Z]{2}$`. The existing `setPodDestination` / `pod_set_destination` path is untouched; destinations stay `unverified` until the operator verifies.
- No code comments, English identifiers, pt UI strings via constants (apart from m6), no cross-space imports (ERP card imports ERP libs and shared components).

## Test quality

- Good: `product-inspect.test.ts` uses the real fake provider and the real functions; the contract test runs the same fixture through the Gelato adapter; the table test of error kinds asserts messages and kinds, not mocks.
- Gaps: (1) no test of `linkVariantToPod` orchestration (guard denied, existing-link read, version pass-through); (2) `prepareLinkSpec` has no case where `spec` carries a forged `provider_snapshot` (covered only for `stripSnapshot` alone); (3) no test that an unchanged re-save yields an identical spec, which would have caught M1; (4) the oversize test uses a 4000-char ASCII value and does not model jsonb text spacing or multibyte (m1); (5) `not.toContain("US")` on the serialized spec is a weak string probe; assert on the `provider_snapshot` keys instead.
- The suite could not be executed here (see Validation); the developer should re-run it in a working environment.
