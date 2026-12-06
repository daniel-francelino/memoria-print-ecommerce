# City dimension: security and privacy review

Scope: uncommitted work for `docs/espacos/storefront-analytics.md` section 21. Files: `supabase/migrations/20270205000300_shop_city_dimension.sql`, `20270205000400_shop_city_report.sql`, `src/lib/shared/analytics/render-city.ts`, `src/lib/site/shop/render-count.server.ts`, `src/lib/erp/analytics/{city.functions.ts,city-derive.ts,traffic-types.ts}`, `src/lib/site/shop/analytics-zone.test.ts`.
Method: static read only. Nothing was executed: no SQL tests, no Vitest, no preview deploy. [E] = seen in code, [H] = hypothesis to confirm.

## Verdict

No blocking finding while `analytics_city_enabled` stays `false`. Fix F1 before turning the switch on. F2 and F3 should go to the jurist with the section 21.9 points.

## Findings (ranked)

### F1 (Medium): the `cf-ipcity` fallback trusts a header the client can send

- [E] `cityOfRequest` uses `request.cf.city`. When that value is missing, empty or not a string, it returns `request.headers.get("cf-ipcity")` (`render-city.ts:21-25`).
- [H] Cloudflare overwrites a client-sent `cf-ipcity` only when the "Add visitor location headers" Managed Transform is on (doc 21.1 d). With the transform off, which is the default, the header comes straight from the client. The fallback runs exactly when Cloudflare has no city for the IP (VPN, datacenter or some mobile IPs), and those are the requests an attacker controls most easily.
- Impact: integrity only. An attacker can write any allowlisted string (letters, space, `'`, `.`, `-`, up to 60 chars, including insults or brand names) as a city in any real country. With one request per name, the attacker can also fill the 25-key daily cap for a `(country, actor)` row so that real cities go to `~other`. The ERP shows these strings to `shop.view` users. This is not XSS: React escapes the text and there is no `dangerouslySetInnerHTML` in `city-drilldown.tsx`.
- The code also departs from the doc. 21.1 (c) says to use one source per release and not to mix `cf.city` (UTF-8) with the header (possibly transliterated). The current code mixes them.
- Fix: read only `request.cf.city`; if it is missing, use `~unknown`. If the preview check (21.1 a) shows that `.cf` does not reach the middleware, switch to the header only, require the Managed Transform, and record that the transform also adds region, postal code, lat/long and timezone headers to every origin request.

### F2 (Medium, privacy): masking is display-only and raw small cells are reachable

- [E] `shop_city_report` returns raw `(city, actor, total)` sums with no masking. Masking and folding happen only in TS (`city-derive.ts`). The function is granted to `authenticated` and gated by `has_action('shop.view')`.
- [E] `shop_analytics_window` accepts any range from 1 to 396 days inside the last 13 months. A `shop.view` user can call the RPC directly through PostgREST with their own session and choose `p_from = p_to`. That returns per-day, per-city counts of 1 or 2. The UI limits windows to 7, 30, 90 and 365 days, but the RPC does not.
- Impact: inside the organisation, a staff member can match "1 likely_human render from small city X on day D" against an order or a customer account from X on D. This makes the 21.9 mitigation "mask below 5 ... no raw export" inaccurate as written. This follows the existing 17.3 decision (no masking in SQL), but city data is much finer than country data.
- Fix (choose one): (a) in `shop_city_report`, fold keys with total `< 5` into `~other` and enforce a minimum window (for example `p_to - p_from + 1 >= 7`), or (b) keep SQL unmasked and tell the jurist plainly that `shop.view` holders can read exact per-day city counts. At least correct the 21.9 wording.

### F3 (Low, privacy): residual singling out in the UI

- [E] The fold logic is correct for the checks it does: `~other` is always folded, cells from 1 to 4 show "< 5", "Outras cidades" is 0 or at least 5 (if needed the smallest visible city is hidden as well), and a row total is hidden when any cell is masked.
- Residual risks: (1) a "< 5" row still names the city when its other column is visible, so "Bragança: < 5 people" shows that someone from Bragança visited in the window. This was accepted in 21.5, but say so to the jurist. (2) The UI offers overlapping windows (7, 30, 90, 365 days), and differencing them is only partly blocked because each window is masked on its own.

### F4 (Low): the SQL key rule is looser than the TS allowlist

- [E] `shop_city_count` rejects only control characters, digits and `/ \ < > @ ? : # ~`. It accepts `" ; % & = + * ( )`, emoji and a leading `-` or `'`. TS `classifyCity` is a strict letters-first allowlist. Today only `service_role` can call the function, and only with TS-classified input, so the risk is defence in depth only.
- [E] There is no SQL injection: the value is passed as a bound parameter to `jsonb_build_object`, and the `~` sentinels cannot be forged because `~` is rejected.
- Note: `=`, `+`, `-` and `@` at the start of a value become formula-injection payloads if a CSV export is ever added. Consider applying the TS allowlist in SQL as well (for example `v_city !~ '^[[:alpha:]][[:alpha:] ''.-]*$'`, after checking how `[[:alpha:]]` behaves under the database collation).

### F5 (Info): bounded growth, verified

- [E] Rows per day are at most ISO countries (about 249) x 5 actors x active rule versions. The primary key prevents duplicates. `T1`, `XX` and `ZZ` are rejected in both TS (`ISO_COUNTRY_CODES`) and SQL.
- [E] Keys per row are at most 25 real cities + `~unknown` + `~other`, each key at most 60 characters. Under `ON CONFLICT DO UPDATE` the cap check and the write share the row lock, so the cap is exact.
- [E] Retention: `shop_analytics_purge` removes rows older than 13 months as the fifth batch step.
- Worst case: about 1.25k rows per day and about 490k rows over 13 months. Acceptable.
- Every counted render also takes a row lock on a hot row, the same pattern as the existing render counter. A render flood adds contention, not unbounded storage.

### F6 (Info): kill switch behaviour

- [E] `analytics_city_enabled boolean not null default false`. `shop_city_count` returns before validation unless both `analytics_render_enabled` and `analytics_city_enabled` are true, and if no settings row exists, `coalesce(..., false)` also makes it return.
- [E] `shop_settings_set` patches only an explicit allowlist that does not include the flag. Only SQL run by Ops can turn it on, which matches the runbook.
- [E] TS still reads the city and sends the RPC when the switch is off. Nothing is stored, but every render costs one extra subrequest. Optionally skip the call when the flag is off.
- [E] The report's `enabled` field mirrors only the city flag. With render off and city on, the UI says "on" but nothing is counted. This is cosmetic.

## Controls verified as correct [E]

- `shop_render_city_daily`: RLS enabled with no policy. `revoke all` from `public, anon, authenticated, service_role`. It is reachable only through the two definer functions. The table holds no IP, user-agent, region, postal code, coordinates, timezone, ASN, product or source column.
- `shop_city_count`: `security definer` with `set search_path = public, pg_temp`. Execute is revoked from `public, anon, authenticated` and granted only to `service_role`. It is also listed in the `ServiceRpc` allowlist.
- `shop_city_report`: `has_action('shop.view')` is checked first, before the window and country checks. Execute is revoked from `public, anon, service_role` and granted to `authenticated`. The country must be `^[A-Z]{2}$` and not `XX` or `ZZ`. Server function: `requireActionServer(Action.Shop.View)`, a zod schema for the input and output, and a constant error message.
- Geo minimisation: `render-city.ts` reads only `cf` then `city` through `Reflect.get`. `analytics-zone.test.ts` blocks `cf-connecting-ip`, `x-forwarded-for`, region, postal, lat/long, timezone, metro and continent in every analytics file, and confines `cf` and `cf-ipcity` to `render-city.ts`.
- Logging: `countSafely` logs only constant tags, never RPC arguments, so the city is never logged.

## Release gates (unchanged plus additions)

1. Fix F1, or confirm on a preview deploy that `request.cf` reaches the middleware and remove the header fallback.
2. Have the jurist decide F2 (raw RPC access, single-day windows) together with 21.9.
3. Run L92 to L94 and the Vitest suites. None were run for this review.
