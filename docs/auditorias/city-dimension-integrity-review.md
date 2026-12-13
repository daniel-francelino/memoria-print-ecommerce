# City dimension: data integrity review

Date: 2026-12-06. Scope: storefront-analytics.md section 21, uncommitted. Files: `supabase/migrations/20270205000300_shop_city_dimension.sql`, `20270205000400_shop_city_report.sql`, `supabase/tests/L92.sql`, `L93.sql`, `L94.sql`, plus the TS write path (`render-city.ts`, `render-count.server.ts`) and read path (`city.functions.ts`, `traffic-types.ts`, `city-derive.ts`).

What was run: read-only SQL on the local container `supabase_db_memoria-print` (catalog queries and pure `SELECT` probes). L92 to L94 were NOT run, because they write data inside a rolled-back transaction and this review was limited to read-only checks. No remote database was touched. No npm checks were run.

Verdict: no blocking findings. The upsert is atomic and the cap is exact under READ COMMITTED. The purge change only adds a step. The migrations add objects and do not rewrite tables. Two medium hardening items and some low items follow.

## Findings (ranked)

### M1. Key and value invariants live only in the function, but a CHECK can enforce them
The doc (21.2) says "a CHECK cannot call the key-count function". A CHECK can't contain a subquery, but it can use immutable jsonpath functions. Tested locally: `jsonb_path_exists`, `jsonb_path_query_array` and `jsonb_array_length` are all `provolatile = 'i'`, and these expressions give the right result on good and bad samples:
```sql
check (not jsonb_path_exists(cities, 'strict $.* ? (@.type() != "number" || @ < 1 || @.floor() != @)'))
check (not jsonb_path_exists(cities, 'strict $.keyvalue().key ? (@ starts with "~" && @ != "~unknown" && @ != "~other")'))
check (jsonb_array_length(jsonb_path_query_array(cities, 'strict $.keyvalue().key ? (!(@ starts with "~"))')) <= 25)
```
Today nothing in the schema stops a superuser or a future definer function from writing `0`, negative numbers, fractions, strings or a third sentinel. Recommendation: add these checks in a new forward migration. The table is new and empty, so there is no validation cost.

### M2. SQL normalisation is weaker than the TS allowlist ("never trust TS" does not fully hold)
Probed with `SELECT` only. SQL keeps these values as city keys: zero-width space (`Lis​boa`), bidi override (`‮Lisboa`), emoji, `%`, `"`, `;`, `=`, full-width and Arabic-Indic digits. `[[:cntrl:]]` does not match Unicode format characters (Cf), and `0-9` covers ASCII digits only. TS `classifyCity` rejects all of these, so the normal write path is safe. A service-role caller that skips TS could still:
- create keys that look identical to real cities and use up cap slots;
- put a bidi-spoofed label into the ERP table;
- store a key of 60 code points that is longer than 60 UTF-16 units. zod `.max(CITY_MAX_LENGTH)` would then reject it, and the whole city report for that country and window would return "unavailable".

Recommendation: in a new migration, change the SQL key rule to an allowlist that matches TS, for example `v_city !~ '^[[:alpha:]][[:alpha:] ''.-]*$'` plus a separate test for combining marks. Add L92 cases for U+200B, U+202E, emoji and non-ASCII digits.

### L1. Cap exactness and the 100-parallel total are argued from PostgreSQL behaviour, not tested
`INSERT ... ON CONFLICT DO UPDATE` locks the existing row and then evaluates the `SET` against the latest committed version, including the `jsonb_object_keys(d.cities)` count. A first insert that races with another waits on the speculative insertion and then takes the update path. This makes the cap check and the write atomic, and the insert path always writes exactly one key. L94, however, is sequential, as its header states. Under REPEATABLE READ or SERIALIZABLE, a concurrent update raises 40001 and that count is lost, silently, because `countSafely` swallows the error. The local default is `read committed`. [confirmar] the same default on production and in the PostgREST role settings. Recommendation: run a pgbench script in an isolated DB (100 parallel calls on one key, and 30 parallel new cities), with authorisation.

### L2. City totals and country totals can differ, and one column does not line up
The two counts are separate RPCs in separate transactions (`render-count.server.ts:53-57`):
- If the country call fails or times out (the `countSafely` budget) and the city call succeeds, a country's city total can be higher than its country total.
- Around UTC midnight, the two calls can land on different days.

21.5 already states that the totals can differ, but only for the "lower" cases (switch turned on later, bucketed rows), not for "city above country". Separately, `city-drilldown` merges `ai_user_fetch` into "Robo e IA" (`city-derive.ts:49-50`), while the country tab keeps Robot and AI as separate columns (`country-derive.ts:15-19`). 21.5 says "AI on request kept separate"; 21.6 lists two columns. The doc contradicts itself. The report SQL is otherwise consistent with the country report: same `day between p_from and p_to`, same `analyticsRangeOf`, sums over all rule versions, grouped by actor. Recommendation: fix the doc (pick one rule) and mention the "city may be higher" case.

### L3. Test gaps
- L94 seeds no old rows in `shop_analytics_daily` or `shop_render_item_daily`, so it does not exercise the order across all five tables.
- L92 has no Unicode format-character, emoji or non-ASCII-digit cases (see M2).
- No test seeds invalid jsonb values to show how the report fails. The report would raise on a non-integer value, because of `e.value::bigint`.

### I1. Informational
- The worst-case row is larger than the doc says. 25 keys of 60 two-byte characters, plus `~other` at the bigint maximum, gives 3640 bytes (measured with `pg_column_size`), not "under about 2 KB". Real city names are far shorter. TOAST compression would apply at the worst case.
- Counters only go up by 1, and no code path decrements them. A bigint overflow is theoretical: it would raise, and the error would be swallowed.
- `cities_since` is the earliest day in the whole table, not per country. This is documented.

## Verified OK
- **Key uniqueness:** primary key on `(day, country_code, actor, rule_version)`. L92 checks one row per tuple.
- **CHECKs:** country `^[A-Z]{2}$` and not `XX`/`ZZ` (so `T1` is rejected), actor list, `rule_version >= 1`, `cities` must be an object. L92 tests the rejections.
- **Sentinels:** `~` is in the forbidden set, so input cannot produce `~other` or `~unknown`; L92 maps `~other`, `~unknown` and `~x` to `~unknown`. Sentinels never count toward the cap. A sentinel key on the insert path is not a problem, because there is only one key.
- **Access:** RLS is on, there are no policies, and the table ACL is `{postgres=arwdDxtm/postgres}`. `shop_city_count` is executable only by service_role. `shop_city_report` is executable only by authenticated users and checks `has_action('shop.view')`.
- **Purge:** the body is identical to `20270205000100` except for the added fifth step (checked with diff). It keeps the signature `(int) returns int`, `security definer`, `volatile`, `search_path`, and service_role-only execute (catalog checked). The city table is purged last and shares the batch limit.
- **Settings row:** `shop_settings` is a singleton (primary key and CHECK on `singleton`), so `limit 1` is deterministic.
- **Production safety:** the migrations only add objects. `ADD COLUMN boolean NOT NULL DEFAULT false` changes metadata only on PG 11+, so there is no table rewrite; it takes only a brief ACCESS EXCLUSIVE lock on the one-row `shop_settings`. The rest is a new table, an index on an empty table, new functions and `create or replace` of the purge. No data is rewritten and no applied migration is edited.
- **Report sums:** L93 checks that the row sum equals the stored counts in the window, that the per-(city, actor) grouping is correct, that other countries are excluded and that sentinels are returned as stored.
