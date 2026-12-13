# Gelato product sync, Phase 2 and 3 review

Scope: uncommitted Phase 2 (suggest, prefill, option mapping, searchProducts) and Phase 3 (region availability, group link). Basis: `git diff`, untracked files, plan "PO decisions". Validation actually run: `npx vitest run src/lib/shared/pod src/lib/erp/pod src/lib/erp/catalog` gave 31 files, 388 tests, exit 0, no load error (the earlier "reading config" error did not recur). Typecheck, lint and UI were not run or exercised by this review.

## Verdict

APPROVE WITH CHANGES. One major finding must be fixed before the group link is used on real data; no blockers.

## Blockers

None.

## Major

### M1. Group link can create a draft for a variant whose paper/weight is unmapped

- `src/lib/erp/pod/group-link.ts:102` checks only `mapVariantOptions(...).ok`. `ok` is true whenever the size maps, even if `unmapped` is non-empty. `POD_PAPER_MAPPING` (`option-mapping.ts:132`) holds only `null` today, so the filter is `PaperFormat` alone and every Papel/Gramatura combination is "unmapped".
- If the search for A4 returns exactly one product (small catalog, provider-side filtering, truncation by 100 not hit), the group link saves it as the single "unambiguous" candidate. Paper and weight were never matched. This contradicts PO decision 2 ("unknown values stay [confirm]. No auto-link.") and decision 8 (never set coating/colour silently).
- Today the A4 poster catalog probably returns many products, so the run would mostly end in `Ambiguous`. That is luck, not a guard.
- Minimal fix: in `runGroupLink`, skip with `NoMapping` (or a new `UnmappedOptions` reason) when `mapping.unmapped.length > 0`. Add a test with `options: [Tamanho A5, Papel X, Gramatura Y]` and a one-candidate provider, expecting no `save` call. Current tests (`group-link.test.ts`) only use a Tamanho option, so this path is untested.

## Minor

- m1. `group-link.ts:128-136`: the candidate is not cross-checked against the mapped size. `getProduct` validates that the product exists, not that its Width/Height match `mapping.size`. A mismatch should skip, not link. Fix: compare snapshot dimensions to `suggestion.sizeMm` (either orientation, small tolerance) before saving.
- m2. `group-link.ts:163-170`: `spec` is built from `prepared.spec` plus new keys after `withSnapshot` applied the 3800-byte bound. Adding five small keys is unlikely to overflow, but the bound is not re-checked. Fix: run `specTextBytes` on the final spec and fail if above `POD_SPEC_MAX_BYTES`.
- m3. `links.functions.ts` `groupLinkProductVariants`: the existing-link read goes through RLS. A user with `Pod.Link` but not `Pod.View` sees no links, so `hasLink` is false. It still fails closed: the RPC receives `p_version = null` and raises `version_conflict` for an existing row (verified in `20270206000100_pod_link_snapshot_compare.sql`, `if p_version is null or l.version <> p_version`). The UI requires both actions. Fix: require `Pod.View` in the handler too (`requireAllActions`, already imported in this file) so the summary is accurate.
- m4. Group link has no confirmation step in the UI (`product-pod-group-link-card.tsx:66`). Double click is blocked by `running` and the server is idempotent (insert once, second writer gets `version_conflict`/`unique_violation`, mapped to a failed line). It writes up to 10 drafts per click, so a confirm is advisable but not required.
- m5. If the HTTP call times out or the network drops mid-run, the client shows only a generic error (`product-pod-group-link-card.tsx:52`) while links already saved persist. Query invalidation runs only after a response. Fix: invalidate in `finally`.
- m6. DPI 300 and bleed 0 are `[confirm]` placeholders (plan decisions 3 and 4) and the group link now writes them into drafts for up to 10 variants per click. Changing `PRINT_PREFILL_DPI` later changes `width_px`/`height_px`, hence the spec hash, so any registered `print_files` must be re-registered. The UI note should say the values are provisional. Mirror of limits is correct: `mmToPx` bounds 1..999_999 match `normalizePrintSpec` and the SQL `^[1-9][0-9]{0,5}$`; `bleed_px` 0 and formats jpeg+png match `PRINT_SPEC_DEFAULTS`; A4 gives 2480x3508 and A5 1748x2480.
- m7. `docs/gelato/gelato-products-api.md:164` types `dimensions` as `MeasureUnit[]`, while its example and the adapter (`schemas.ts`, `mapProduct`) use a `Width/Height` map. The parse is tolerant (`catch(undefined)`), so an array response gives null dimensions and the prefill falls back to the option size. This is safe but silent. Confirm the real shape at the first live read.

## Nit

- n1. `group-link.ts:12` `POD_GROUP_LINK_DEFAULT_ORIENTATION` is unused (dead export).
- n2. `group-link.test.ts` `onlyOne` returns the A5 product for any uid, so the "linked" assertions do not prove the saved spec follows the candidate's own snapshot.
- n3. `group-link.ts:117-122` caches a failed search per option key, so later variants with the same key reuse the failure without retry. Acceptable; noted.

## Checks that passed

1. Group link safety: it only calls `pod_link_variant` with `p_version: null`, so an existing row for the same provider gives `version_conflict`, and a non-retired link on another provider gives `pod_variant_already_linked`. It never writes destinations or status (new rows default to `draft`; the RPC resets only on update, never reached with null version). Skips: non-external, any existing link (including retired), unmapped size, ambiguous or truncated candidates, validation warning (not saved), rate limit (halts the rest). Limit 10 attempts per run and a 500 ms sleep between attempts; failure is per variant and does not stop the others.
2. Prefill: orientation swap (`ver` gives short side as width, `hor` the opposite) is right; zero or non-finite sizes give null. The UI shows a proposal and applies it only via an explicit button (`variant-pod-link-card.tsx:167`); nothing is saved silently.
3. Stock display: `checkProductAvailability` fails closed to `unknown`/`not_applicable`; the only consumers are the two cards (grep of `getVariantPodAvailability`, `PodAvailabilityState`, `checkProductAvailability` finds no gating). The UI text states it is informational only.
4. Adapter: search body (`attributeFilters`, `limit`<=100, `offset`) and region-availability body (`products`, 1..250, deduplicated) match the docs. Both use `idempotentRequest` (read semantics, bounded retries and deadline); errors are typed `PodError` without URL or key. Unknown statuses map to `unknown`. Tests cover malformed items, 250 bound and 404 without retry.
5. Permissions: `inspectPodProduct`, `suggestPodProducts`, `getPodVariantHints`, `groupLinkProductVariants` use `Action.Pod.Link`; `getVariantPodAvailability` uses `Action.Pod.View`; no new permission. Inputs validated by zod (`uuid`, provider regex, uid max); the group-link response contains only SKU, product uid and messages.
6. Project rules: no code comments found in the new files; code in English, UI strings in constants (pt); the group link card imports only shared and erp modules, no cross-space import. `SelectOption.disabled` is a backward-compatible shared change.

## Residual risks

Migration `20270206000100_pod_link_snapshot_compare.sql` is not applied; until it is, re-saving a link with a refreshed snapshot resets it to draft (old behaviour). All Gelato attribute values (`PaperFormat`, `PaperType`, catalog `posters`) remain `[confirm]` and no live call was made.
