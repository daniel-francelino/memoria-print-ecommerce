# Review: market restructure step 11b (price suggestions and drift report)

Scope: static read only. Nothing executed (no SQL, no CLI, no build). Depends on never-executed migrations 0510/0600/0610/0620; L83 is hand-computed and unrun.

Verdict: APPROVE WITH CONDITIONS. No blocker. Fix F1 (quote trust signal) before the owner relies on "Dentro do mínimo". Run L83 plus L80 on a local DB before merge.

## Findings (ranked)

### F1 - Medium - Non-strict economics shows sandbox/manual/stale quotes as "ok"
- `supabase/migrations/20270203000900_price_suggestions.sql:100,180` call economics with `p_strict=false`. The jsonb already returns `quote_environment` and `quote_source` (0600:417), but neither the SQL nor the UI exposes them.
- Impact: the owner sees "Dentro do mínimo" (`price-suggestions-view.ts:57`) and may save and activate. Activation is still gated (strict), so no unsafe price goes live. The cost is a misleading green state and a late rejection at activation. In drift, an active price whose quote later went stale or sandbox is reported "ok", which defeats the purpose of drift.
- Fix: add output columns `quote_environment`, `quote_source` and a `quote_trusted boolean`. Show a warning chip ("Cotação de teste/manual") in the panel and drift card. Alternatively, call strict in a second pass and report `quote_*` as its own status.

### F2 - Low - FX rate has no age check
- `...0900.sql:64-69`: the latest rate is used however old it is. `fx_as_of` is displayed but nothing warns when the rate is days old. The ECB rate is published daily, so a stale-rate banner is cheap. The doc does not require a limit, so this is a suggestion.

### F3 - Low - Save is not atomic (by design, acceptable)
- `price-suggestions.functions.ts:123-145`: up to 200 separate RPC calls, one transaction each. Partial failure is reported per row (`outcomes`) and the UI shows `SAVE_PARTIAL` plus a toast per failed row (panel:131-139). Version conflicts surface per row. This is acceptable for drafts.
- The minimum check at :114-120 and the write at :133 are not in one transaction (TOCTOU if a cost quote changes in between). It is harmless because activation re-checks strictly.
- A tampered client cannot go below the floor through this function. A row is rejected if the variant is not in the market, the minimum is null (any non-ok/below_minimum status), or the price is under the minimum. Zod bounds are 1..PRICE_CENTS_MAX, int, max 200 items, uuid, currency regex.
- A user with `markets.configure` and `prices.update` can still call `market_price_set` directly with any amount (RPC granted to authenticated). The floor is enforced only at activation, which is the intended design (0600). No change needed.
- Duplicate `variantId` in `items`: the second call fails with `version_conflict` (null version) or succeeds. Harmless. Optionally reject duplicates in zod.

### F4 - Low - Drift card hardcodes `endingCents: 90`
- `price-drift-card.tsx:128`. The suggested new price in drift ignores the ending chosen in the panel. This is consistent with the .90 owner decision. A shared constant is already available (`DEFAULT_ENDING_CENTS`); use it instead of the literal. The same literal appears at `price-suggestions.functions.ts:117` (harmless there, since the minimum does not depend on the ending).

### F5 - Low - Statuses without a pt-PT label
- `price-suggestions-view.ts:56-63` covers six statuses. Economics can also return `multi_currency_not_ready`, `currency_mismatch`, `margin_unset`, `price_unknown`, `payment_method_missing`, `fee_unknown`, `shipping_unset`, `impossible`. All fall back to "Não calculável", which hides an actionable reason (for example "taxas de pagamento por moeda em falta"). Add labels. `SuggestionStatus` in the types file only lists the six.

### F6 - Info - SQL and test header comments
- `...0900.sql:1-8` and `L83.sql:1-3,5` contain comments. This matches the existing migration/test convention, but AGENTS.md says "no comments". Confirm the SQL exception is accepted. No comments found in the TS/TSX files.

## Checklist results

1. Read-only and guards: PASS.
   - Both functions are `stable security definer set search_path = public`, with no writes.
   - They check `has_action('markets.view') and has_action('costs.view')` first.
   - `revoke ... from public, anon`, then `grant ... to authenticated` (:218-222). `market_price_round_up` is revoked from authenticated and callable only inside the definer functions and by the owner (L83 line 78 runs as superuser, which is fine).
   - Calls to `fx_latest_rate_micro` and `market_unit_economics_calc` work as the definer, although both are revoked from authenticated.
   - `#variable_conflict use_column` plus qualified columns: no ambiguity found.
2. Rounding: PASS.
   - `p_cents + ((end - p_cents%100 + 100) % 100)` is non-negative, never rounds down, and is exact for 0..99.
   - Input is validated (null, negative, ending outside 0..99 return null). Overflow is unreachable (cap 100,000,000).
   - I recomputed the L83 vectors independently: (1547,90)=1590; (1590,90)=1590; (1591,90)=1690; (1,90)=90; (1547,99)=1599; (1547,0)=1600; (99,0)=100. All match.
3. Suggestion math: PASS.
   - `market_fx_convert_cents(eur, rate, 0, true)` uses numeric integer math with ceiling, then round-up to the ending, so the seller never loses to rounding.
   - A null conversion or a result over the cap becomes `impossible` with no suggestion.
   - A missing rate gives a null suggestion, and economics reports `fx_rate_missing` (or an earlier gate status).
   - Vectors: 1406 x 1.10 = 1546.6 -> 1547 -> 1590 and 1300 x 1.10 = 1430 -> 1490, both correct.
4. Minimum and statuses: PASS apart from F1.
   - The floor is EUR 352 converted at 1.10 with buffer 0 and ceiling = 388 (0600:256-262). The L83 expectation of 388 is correct.
   - USD minimum 1572: I recomputed it independently. Product 1000 -> 1122, shipping 500 -> 561 (buffer 2%). At price 1572 the fee on 2133 is 31.995, which gives 32 plus 30 = 62, so margin = 388, which meets the floor. At 1571 the margin is 387, which fails. The minimum is therefore 1572, and the shortfalls of 82 (1490) and 72 (1500) are right.
   - The warning band for 1575 is `margin < 388 + 39 = 427` and the margin is about 390, so it is "warning". Correct.
   - Statuses `ok`, `below_minimum`, `cost_unknown`, `fx_rate_missing`, `fx_buffer_unknown`, `currency_not_released` come straight from economics. The order in L83 matches the economics gate order.
5. Server save: see F3. Permissions are `markets.configure` + `prices.update` + `costs.view` + `markets.view` (a superset of the doc). Activation stays separate. Version handling is passed through to `market_price_set`: the draft version, or null for a new draft.
6. UI: PASS.
   - Below-minimum rows have a disabled checkbox until edited (`decideRow`).
   - Money parsing is integer-only (`parseAmountToCents` regex, `padEnd`, no floats, bounded).
   - Copy lives in constants. Checkboxes and fields have aria-labels. Row highlight is paired with text, not color alone.
   - `key` includes `dataUpdatedAt`, so versions reload after save.
   - Gap: for a below-minimum row the user edits to a valid amount, the checkbox starts unchecked and must be ticked manually. This is acceptable and safe.
7. Doc and owner decisions: consistent.
   - ECB reference rate: yes.
   - .90 rounded up: yes.
   - The owner reviews every amount: yes, nothing is auto-saved or auto-activated.
   - Floor = 10 EUR converted: yes, via economics.
   - The drift report is read-only.

## Test gaps (L83)
- There is no anon-role denial test. Add `set local role anon` and expect `permission denied`.
- There is no test that a `costs.view`-only or `markets.view`-only user is forbidden. Only a random user is tested.
- There is no sandbox/manual quote case. This would document F1 as a known behavior.
- There is no test of the cap or overflow path (an EUR price near the maximum).
- There is no test of the save function. It is TypeScript and there is no runner for server functions. `price-suggestions-view.test.ts` covers the pure helpers (not re-run here).

## Validation done
Static review only. Not run: typecheck, lint, SQL, L83.
