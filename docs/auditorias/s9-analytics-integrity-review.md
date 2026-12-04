# S9 storefront analytics: integrity review

Scope: read-only static review. Nothing executed against a database (migration not applied). Evidence is file:line.

## Verdict

No blocking finding. Approve to apply in a test environment. Four non-blocking findings (F1-F4) should be fixed or labelled before the numbers are trusted for decisions. Production store is closed, so there is no history to corrupt.

## What holds (verified)

- Atomic counter: single `insert ... on conflict (...) do update set total = d.total + 1` on a unique expression index (migration 27-28, 49-52). Concurrent increments serialize on the row lock; no lost update. `coalesce(product_id, zero-uuid)` is in both the index and the conflict target, so null product rows conflict correctly.
- Allowlist: CHECK on `event` (21), `country_code` format (22), `language` (24), `total >= 0` (25); function re-checks event (40) and rejects unknown market (43-46). Unknown product becomes null (47), bad/null language becomes `und` (48; `null ~ ...` is null, falls to else).
- No identifier columns; table RLS on, all grants revoked (30-31). Report returns only country/event/total, grouped, so rows are bounded (about countries x 4) and there is no id leakage (94-101).
- Report guard `has_action('shop.view')` (87), range check null/from>to/over 400 days (90). Grants: authenticated only (180, 185).
- Day boundary: `count` uses UTC date (50); the TS range uses `toISOString` (UTC) in `funnel-types.ts:79-82`; ops panel uses UTC date of `v_since` (136). Count and report agree. Store timezone is not used; a day bucket differs from Lisbon local day by 0-1 h. Label only.
- Purge: batched by `day` order, limit 1..5000 (110-118), wired in `handlers.ts:111`. Purge is by whole day, so a rate over any window older than 13 months is simply absent for both numerator and denominator; no skew inside the retained window.
- Replay detection (answer): it is NOT in the SQL and not by unique key. Counters are plain increments with no per-event dedupe.
  - `checkout_begin`: caller-side, `if (!snapshot.replayed)` where `replayed` comes from the begin RPC idempotency key (`src/lib/site/shop/checkout.ts:218`).
  - `paid`: caller-side, only when the process outcome result is `checkout_settled`; a replay returns `checkout_replayed` (`20270107000100_shop_checkout_events.sql:164`, `analytics-count.ts:16-24,47-51`). SQL additionally requires checkout `state = 'paid'` (migration 77).
  - Consequence: dedupe is correct for webhook redelivery, but calling `shop_analytics_count_paid` or `_checkout_begin` twice from any future caller double counts. Acceptable, but document it.
- `conversionBpsOf` is zero-division safe and capped at 100% (`ops-panels-types.ts:96-102`); `ratioBps` and `abandonedOf` likewise (`funnel-types.ts:71-77`).
- H1 numerator and denominator are now both from `shop_analytics_daily`, same table, same day filter, same market country (migration 166-172). Consent no longer affects the rate. `visitors` and `paid_orders` are informational only.

## Findings (ranked)

### F1 (non-blocking, medium): paid is undercounted by every non-webhook-ingest settle path, so abandoned is overstated

Paid is counted only in `ingest.ts:237` after a first-time `checkout_settled`. Paths that settle without counting:
- `gateway_events_sweep` (`handlers.ts:53-57`, only expires siblings).
- Manual `reprocessGatewayEvent` (`reprocess.ts:45-51`).
- Crash or worker cancel after the settle commit and before the count (budget 1.5 s, `analytics-count.ts:26-45`, count swallowed). The next delivery returns `checkout_replayed`, so it is never counted: permanent loss, no repair.

Same loss for begin: if the first call fails after `attach` but before `notifyStarted`, the retry has `replayed = true` and is not counted (`checkout.ts:218`).

Bias (arithmetic): with B begins, P true paid, loss fraction u of paid: shown paid = P(1-u), abandoned = B-P+uP, rate = P(1-u)/B. Example B=100, P=20, u=5%: rate 19.0% instead of 20.0% (relative -5%), abandoned 81 instead of 80. Bias is bounded and always downward for the rate; it is small when sweeps are rare and grows with webhook outages (u=30% gives 14% instead of 20%). The reverse bias (begin undercount) inflates the rate. The `Math.min(10000, ...)` cap in `ratioBps` and `conversionBpsOf` would hide paid > begin instead of surfacing it (also possible for checkouts begun before deploy and paid after).

Recommendation: derive the numerator from truth, not the counter. For the same period compute a cohort: `count(*) filter (state = 'paid')` over `shop_checkouts` created in the window, grouped by market country, with the denominator also taken from `shop_checkouts` created in the window (no counter dependency, no replay logic). Caveat: `shop_checkouts` retention is about 30 days (storefront-analytics.md section 7), so keep the counters for long ranges and use the table for the last 30 days. Minimum alternative: keep the counters, add a read-only reconcile (counter paid vs `shop_checkouts` paid for the last 30 days) and show the difference; do not cap silently, flag paid > begin.

### F2 (non-blocking, medium): conversion window and population differ between the panel columns

`ops_panel_conversion` uses `now() - p_days` for orders/visitors (`created_at >= v_since`, 144/147/163) but whole UTC days for counters (`x.day >= v_day`, 150/170). The counter window is up to 24 h longer. Additionally:
- `paid_counted` is bucketed by payment day, `checkouts` by begin day (event-date, not cohort). Around window edges a checkout begun before and paid inside (or reverse) shifts the rate. Checkouts live up to the session expiry, so edge effect is about one day.
- `paid_orders` (orders table, delivery address country, `channel = 'site'`, by order created_at) is a different population from `paid_counted` (market country, by payment day). Both appear side by side with no reconcile, which can confuse the owner. Divergence is expected and should be explained in the note, or removed after F1.
- Two different windows exist: panel p_days (30 default, up to 365), funnel panel 30 UTC days inclusive.

Recommendation: label "contagens por dia UTC, janela inclui o dia inicial inteiro", or compute orders-based columns with the same `v_day` boundary (`created_at >= v_day::timestamptz`).

### F3 (non-blocking, low-medium): "since the same date" before the counters existed

Counter rows exist only from apply date. Within a window that starts before the apply date, both `checkouts` and `paid_counted` are zero for the earlier days, while `paid_orders` and `visitors` still cover them. The rate is then correct for the counted days but `paid_orders` > `paid_counted` and nothing says why. Also checkouts in flight at deploy produce paid without begin (paid > begin; hidden by the cap). No backfill is attempted (correct; invented history would be worse). Production store is closed, so impact is minimal today.
Recommendation: show the first counter day (`min(day)`) or note "contadores desde <data>" in both panels; do not backfill without reconciling with `shop_checkouts`.

### F4 (non-blocking, low): doc and retention-range mismatch

- Report accepts 400 days (migration 90) but purge keeps 13 months (about 395-396 days). A 400-day request can return a partial oldest edge. Lower the cap to 365 or document. Panel and funnel use 30-365, so no current impact.
- `docs/espacos/storefront-analytics.md` lines 3 and 32 still say "not implemented" and H1 open; update to record H1 fixed and the counter semantics (project rule: no contradictions).
- `shop_analytics_purge` uses `ctid in (select ... order by day limit n)` without `for update skip locked`; safe here because rows older than 13 months are never incremented, but two overlapping purge jobs only waste work.
- `abandoned` also includes checkouts still open (awaiting payment up to session expiry), so the newest day is overstated; label as "abandonados (inclui em andamento)".

## After-apply test checklist (isolated DB only)

1. Apply migration; confirm table has RLS and no grants (`anon`, `authenticated`, `service_role` cannot select); functions callable only by the intended roles (report only `authenticated`).
2. `shop_analytics_count`: unknown event raises `analytics_invalid`; unknown market raises; unknown product stores null; language `pt-PT`, `''`, null stores `und`; `PT` upper stores `und`.
3. Same call 2x gives one row with total 2 (null product and non-null product). 50 parallel calls (psql `\parallel` or pgbench) give total = 50, no duplicate rows.
4. `checkout_begin(checkout)` with unknown checkout raises; with known checkout reads market and locale from the DB (pass a bogus browser locale to the app and confirm it is ignored). Replay of the same checkout request: counter increments once (confirm `replayed` path).
5. `paid(session)`: no-op when checkout not `paid`; increments once for a settle; webhook redelivery gives `checkout_replayed` and no increment; sweep/reprocess settle gives no increment (documents F1); simulate a count failure after settle and confirm the loss.
6. Reconcile query: counters for last 30 days vs `shop_checkouts` state counts per market country; expect paid_counted <= paid in table; record the gap.
7. Report: user without `shop.view` gets `forbidden`; from > to, null, and range 401 days get `analytics_invalid`; range with no rows returns `[]`; output keys are only country_code, event, total.
8. Day boundary: insert around 23:59:59Z and 00:00:00Z (set clock in test); check the panel `v_day` window against the TS `funnelRangeOf` range for the same instant.
9. `ops_panel_conversion`: country with checkouts 0 gives null conversion (UI shows dash); paid > begin shows 100% (confirm intended or surface); country only in orders has zeros for counters; user lacking `pod.view` gets `forbidden`; signature and grants unchanged versus `20270123000100_ops_panels.sql:262-266`.
10. Purge: seed rows at 12 and 14 months; run with limit 1 repeatedly; only 14-month rows are deleted, oldest day first; return value 0 when done; limits 0 and 5001 raise `analytics_purge_invalid`.
11. `npm run check:consistency` and `npm run db:types` after apply (`database.types.ts` currently lists only `shop_analytics_report`; the other functions are service-only and referenced by name in `service.server.ts:56-59`).
