# Customer area P0/P1 - security and data-integrity review

Scope: uncommitted favorites (F8), support/claim links, track-form and thanks changes. Read-only static review. Nothing was executed: the migration was not applied, tests, lint and typecheck were not run.

## Verdict

**No blocking findings.** Ownership, RLS, revokes, erase cascade, limit race, idempotency and no-store all match the existing account pattern. Seven non-blocking items are below. Confirm the migration with a real apply plus SQL tests before release (see N7).

## Verified (evidence)

| Check | Result | Evidence |
|---|---|---|
| Ownership from the session token hash only | OK. Every function resolves `v_account := customer_session_account(p_token_hash)`. No account id comes from the app. The function checks active session, idle and absolute expiry, and `a.status = 'active'`. | `supabase/migrations/20270202001000_customer_favorites.sql:32,63,78`; `20270202000900_customer_account_slice3_fixes.sql:23-31` |
| RLS and revokes | OK. RLS is on with no policy. `revoke all` covers public, anon, authenticated and service_role, as on `customer_*` in 000100. Functions: revoke from public, anon and authenticated, grant to service_role only. | migration `:25-26,112-117`; `20270202000100_customer_account_tables.sql:31,51,...` |
| Erase removes favorites | OK. `customer_account_erase` (current version in 000900) runs `delete from customer_accounts where id = v_account`. The FK `account_id ... on delete cascade` removes the rows. Erase was not edited. | `000900:~345`; migration `:17` |
| 50-limit race | OK. `select ... for update` on the account row serialises concurrent sets per account. The count and insert run after the lock, in one transaction. | migration `:40,53-56` |
| Idempotency | OK. Add when present returns ok. Remove of an absent row returns ok. PK `(account_id, product_id)` is a backstop. | migration `:42,45,20` |
| search_path and definer | OK. All three use `security definer set search_path = public, pg_temp`. Read functions are `stable`. | migration `:29,61,76` |
| Same-origin, rate limit, no-store | OK on all three server functions: `markNoStore()` is first, `isSameOrigin()` is enforced via `ipHashOf`, per-IP limit applies (`allowed` fails closed on error). Same shape as `account-orders.functions.ts`. | `account-favorites.functions.ts:41-72`; `account-favorites.ts:119-128`; `rate-limit.ts:3-14` |
| Logs | OK. Only constant reason codes go to `logError`. The token, product and market are not logged. | `account-favorites.ts:140-203` |
| Cart path | OK. "Add to bag" reuses `addToCart({marketId, variantId, quantity: 1})`. The variant id comes from the server list, and the server re-prices. There is no new write or price path. | `favorites-list.tsx:59-64`; migration `:13` |
| mailto | OK. `mailtoUrl(subject)` carries only a subject. The body, user e-mail and token are absent. The only variable is the order number, in the order pages. | `lib/shared/contact.ts:10-12`; `support-link.tsx:7-12` |
| /track and /thanks | OK. The `TrackForm` diff only wraps `TrackingOrderView` in a div and adds `ClaimCta`. Request and verify logic is untouched. `ClaimCta` and the track link are static `<a href>` to `/account/sign-up` and `/account/sign-in` with no query string, so no e-mail or order data goes into URLs. | `git diff --cached` of `track-form.tsx`, `track.tsx`, `thanks.tsx`; `claim-cta.tsx` |
| Cache poisoning | OK. The heart state comes from a separate POST server function (`no-store`), not from the cached public catalog. `ProductCard`/`ProductDetail` only receive the product id. React Query keys: ids `gcTime: 0`, list `gcTime: 0`. `listAccountFavorites` merges images from `readCached()` after the personal read, and the cached object is not mutated (`.map` creates new objects). | `use-favorites.ts:34-47`; `account-favorites.functions.ts:67-71` |

## Findings (all non-blocking)

**N1 - Medium: ids and list share one per-IP read budget (240/h) and fail closed.** A shared IP (office or carrier NAT) can exhaust it. Then `useFavoriteIds` errors, `ids.data` is undefined, and every heart becomes `aria-disabled` and ignores clicks (`favorite-button.tsx:43-47`). Every catalog page mount can call the ids function (`staleTime` 30 s, `gcTime` 0). No security impact; availability and UX only. Suggest keying the limit on the account (token hash) as well, or raising the budget.

**N2 - Low: N+1 in `customer_favorites_list`.** It calls `shop_product` once per favorite, up to 50 times (migration `:91-108`). Each call re-runs the gate, the market lookup and the variant price subqueries, and `shop_product` sets `statement_timeout = '3s'` per call. The result is bounded: 50 rows, 240 requests per hour per IP, authenticated only. Acceptable for launch. If the catalog grows, replace it with a set-based query. Measure with 50 favorites on a real database before release.

**N3 - Low: FK violation on concurrent erase or product delete.** Between `customer_session_account` and the `for update`, an erase can delete the account. The following insert then raises an FK error (`:56`). The server function catches it and returns the generic failure, with no data leak. It could be made clean by re-checking `found` after the `perform` (`:40`).

**N4 - Low: erase does not clear favorites caches in the client.** `erase-account-panel.tsx:63-67` removes orders, sessions and security-events queries but not `AccountFavorites` or `AccountFavoriteIds`, unlike `account-nav.tsx` sign-out. Both queries have `gcTime: 0` and the session is set to signed-out, so exposure is minimal. Add the two `removeQueries` for symmetry. Other sign-out paths (revoke current session in `sessions-panel.tsx`) rely on `gcTime: 0` only.

**N5 - Low: `FavoriteButton` sign-in link uses the raw `ACCOUNT_SIGN_IN_PATH`** (`favorite-button.tsx:34`), while `claim-cta.tsx` and `track.tsx` use `accountHref(...)` (which applies `toPublicPath`). If the path mapping matters on the public host, the heart link could miss it. It also drops the return-to, so the guest loses the product after sign-in. Align with `accountHref`.

**N6 - Info: `ClaimCta` shows on `/thanks` and `/track` even for signed-in users.** This is cosmetic, with no data impact. `shop_product` (existing) uses `set search_path = public` without `pg_temp` (`20270103000100_shop_catalog_public.sql:141`). This is pre-existing and outside the scope of this change. Favorites of products that are later deactivated stay stored until erase or product delete. That is fine for retention, because only (account, product, time) is kept.

**N7 - Process: no SQL-level tests.** `account-favorites.test.ts` covers the TS layer only (mocked `rpc`). The ownership, limit, cascade and revoke guarantees above are verified by reading, not by execution. Before release, in a test database: apply the migration; run `npm run check:consistency` and `npm run db:types`; call the functions as anon and authenticated (expect permission denied) and with a foreign or expired token (expect `none`); race two adds at 49 favorites (expect one `ok` and one `limit`); erase an account and confirm the rows are gone.

## Not verified

Live database behaviour, rate-limit table behaviour under load, and the `[confirmar]` product decisions (retention, locale allowlist) were not checked.
