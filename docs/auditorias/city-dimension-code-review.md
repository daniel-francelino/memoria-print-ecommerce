# City dimension: independent code review

Scope: uncommitted work for `docs/espacos/storefront-analytics.md` section 21. Method: static read of the diff and files plus the spec. Nothing was executed (no typecheck, lint, vitest, SQL tests); findings are from reading only.

Verdict: approve with minor changes. No blocking defect found. The country path is unchanged in behaviour, the SQL matches the spec, and the masking logic holds on my analysis.

## Findings (ranked)

### Medium

1. **Client-controllable city fallback can fill the cap.** `src/lib/shared/analytics/render-city.ts:21-25`. `cityOfRequest` falls back to the `cf-ipcity` request header whenever `request.cf.city` is empty, which is common (mobile, VPN). Cloudflare only overwrites that header when the Managed Transform is on (spec 21.1 d, still `[confirmar]`). If it is not overwritten, any client with a browser-like user-agent (classified `likely_human`) can send 25 junk letter-only cities per country per day. Real cities then land in `~other`. Hypothesis, not verified. Recommendation: drop the header fallback until 21.1 (a) to (d) are confirmed on a preview, or keep it behind the same check that gates the release.

2. **Extra RPC on every render while the city switch is off.** `src/lib/site/shop/render-count.server.ts:53-57`. `countRender` always issues a second `shop_city_count` call for ISO countries. With `analytics_city_enabled = false` (the default) the function reads `shop_settings` and returns. This is a DB round trip per render for no data. The spec accepts one extra subrequest (21.3), so this is a cost note, not a defect. The sequential `await` also delays the city call if the country call is slow, but it stays inside `runInBackground` and `countSafely` swallows errors. The tests at `render-count.server.test.ts:328,347` cover hang and throw.

3. **Concurrency requirements of 21.8 are not tested in SQL.** `supabase/tests/L94.sql:1-4`. The spec asks for 100 parallel calls and 30 parallel new cities never above 25 keys. The file states it runs 100 sequential increments and defers parallelism to pgbench. The atomic-cap claim (row lock from `ON CONFLICT DO UPDATE`) is therefore unproven. By reading, the SQL at `20270205000300_shop_city_dimension.sql:45-54` is correct under READ COMMITTED, because the update re-evaluates the `CASE` against the locked latest row version. Add the pgbench script or record a manual run before enabling the flag.

### Low

4. **Masking is applied in the browser, not on the server.** `src/lib/erp/analytics/city.functions.ts:28-33` returns raw per-city counts below 5. `cityViewOf` runs in `city-drilldown.tsx:63`. The raw rows are visible in the network response to any `shop.view` holder, and `shop_city_report` is callable directly by `authenticated`. This matches the existing pattern (spec 17.3) and the audience is admins. It matters only for the jurist answer in 21.9; mention it there.

5. **SQL normalisation is weaker than the TS allowlist.** `20270205000300_shop_city_dimension.sql:41-44`. SQL rejects control characters, digits and `/ \ < > @ ? : # ~`. It accepts other characters such as `"`, `&`, `;`, `{`, emoji, and zero-width or non-ASCII controls (`[[:cntrl:]]` does not cover U+200B). `classifyCity` (`render-city.ts:4`) rejects all of these, and `shop_city_count` is `service_role` only, so it is defence in depth. This follows spec 21.2 as written. Optional: align the SQL pattern with the letters-only rule. Also `\s` in SQL may not match NBSP in a C locale, while JS `\s` does.

6. **`classifyCity` rejects some valid names.** `render-city.ts:4`. Names with a leading apostrophe (`'s-Hertogenbosch`), a typographic apostrophe (`L’Aquila`) or parentheses (`Frankfurt (Oder)`) become `~unknown`. This is spec-compliant but loses data. Accept or widen the allowlist.

7. **Unused `totals` in `CityView`.** `city-derive.ts:29,146-152`. `totals` is computed and never rendered (`city-drilldown.tsx`). Not a leak (good, since showing it would expose exact sums), but it is dead surface. Remove it, or add a test that it must never reach the UI.

8. **AI-on-request is merged into the "Robô e IA" column.** `city-derive.ts:49-50` maps everything that is not `likely_human` to `bots`. Spec 21.5 says AI on request stays separate "as in the country tab", yet the same section and 21.6 name only two columns. Ambiguous spec; the code follows 21.6. Confirm with the owner and add a notice line if intended.

9. **Redundant index.** `20270205000300_shop_city_dimension.sql:21`. The primary key `(day, country_code, actor, rule_version)` already serves `day` range scans and the purge. The extra index only adds write cost on a hot table.

10. **Weak sentinel check in `check-consistency`.** `scripts/check-consistency.mjs:222-226` only tests that `'~unknown'` and `'~other'` appear somewhere in the concatenated SQL. The cap regex at `:228-231` is precise and good.

11. **Drill-down persists after the period changes.** `countries-tab.tsx:268,306`. `cityCountry` stays set when `days` changes, even if that country no longer qualifies for the button (person under 5 in the new window). The drill-down itself still masks correctly. Cosmetic.

## Verified, no issue

- **Spec match:** table, constraints (`XX`, `ZZ`, `T1`, actor, rule_version, object check), RLS on with all grants revoked, default-off switch, both switches required, kill switch before validation, `analytics_invalid` codes, cap 25 on non-sentinel keys with `~other` overflow, sentinels not counted, NFC, 1..60 length.
- **Sentinel spoofing:** `~` is in the forbidden set, so a client city containing `~` becomes `~unknown`. Only the two sentinels can start with `~`. `like '~%'` is safe (`~` is not a LIKE wildcard). L92 tests `~other`, `~unknown`, `~x`.
- **Cap:** the count subquery runs on the locked existing row; the first insert has one key. Existing keys keep incrementing past the cap. `~other` increments are correct.
- **Purge:** the body is byte-equivalent to `20270205000100` plus a fifth step for the city table. The batch limit is shared, the error code and signature are unchanged, and the revoke/grant is repeated.
- **Grants and permission:** `shop_city_count` is revoked from `public, anon, authenticated` and granted to `service_role`. `shop_city_report` checks `has_action('shop.view')` first and then `shop_analytics_window`; it is revoked from `service_role` and granted to `authenticated`. Country validation is correct. `ServiceRpc.ShopCityCount` is in the allowlist test.
- **Country path regression:** `renderRpcArgs` is untouched. `countRender` awaits the country call first, and the city call only runs for ISO codes (`cityRpcArgs`). `classifyRender` only adds a `city` field. `analytics-zone.test.ts` C1/C8 confine `request.cf` and `cf-ipcity` to `render-city.ts` and the constant.
- **Masking (`city-derive.ts`):**
  - Cells of 1..4 fold into "Outras cidades". `~other` is always folded.
  - When the folded sum is 1..4 and a visible city exists, the smallest visible city is folded too. That city's value is at least 5, so the sum is at least 5 and a single step is enough. Its cell becomes hidden ("-") and the row total is hidden.
  - With nothing visible left to fold, the row shows "< 5" (no exact value).
  - Row totals appear only when no cell is masked. Rows whose displayed cells are all masked or zero are dropped (they are in the folded row).
  - `total - sum(shown)` equals the folded row, which is 0 or at least 5, or "< 5" when it cannot be topped up.
  - No leak found across person/bot columns.
- **Project rules:** no comments in the new files, strings in `analytics-texts.ts`, constants named (`CITY_*`, `RenderCityBucket`), English code and pt-BR UI, reuse of `ReportBody`, `SectionCard`, the `bag-country.functions.ts` pattern, and `requireActionServer(Action.Shop.View)`. Hooks are called before the early return in `CountriesContent`.

## Not done

- No command was run. Before merge: `npm run typecheck`, `lint`, `check:consistency`, `format:check`, vitest, and L92 to L94 on an isolated DB, plus the pgbench concurrency run (finding 3).
- Release gates from 21.8 and 21.9 (preview check of `cf.city` and the header, jurist answer) remain open; keep `analytics_city_enabled` false until then.
