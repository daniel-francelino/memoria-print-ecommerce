# Favorite count: design and security review

Date: 2026-12-17. Scope: D-favcount (show the count on the product page only at 10 or more, aggregate only, cache 1 h). Design review only; no code changed.

## Evidence

| Item | Finding |
|---|---|
| Table | `customer_favorites (account_id, product_id, created_at)`, RLS on, all grants revoked incl. `service_role` (`supabase/migrations/20270202001000_customer_favorites.sql:16-26`) |
| Existing functions | `customer_favorites_set/ids/list`, security definer, `service_role` only, session-token based. No aggregate exists |
| Erasure | `customer_account_erase` deletes the `customer_accounts` row in the same call; FK `on delete cascade` removes favorites at once. `customer_accounts.status` only allows `active`, so there is no "under erasure" state |
| Product delete | FK cascade removes favorites |
| Production (read-only query, 2026-12-17) | Migration `20270202001000` recorded as applied; table `customer_favorites` and the three functions exist. Latest applied version `20270223001600` |

## 1. Function contract

| Item | Rule |
|---|---|
| Name | `public.shop_product_favorite_count(p_product uuid) returns int` |
| Kind | `language sql stable security definer set search_path = public, pg_temp` |
| Grants | `revoke all ... from public, anon, authenticated`; `grant execute ... to service_role` only |
| Result | `count(*)` when `>= threshold`, otherwise `null`. Also `null` for unknown, deleted, inactive or non-authorial product (same answer as under threshold) |
| Filter | Join `products` with `status = 'active' and offer = 'authorial'` (same rule as `customer_favorites_set`) |
| Output | One integer or null. Never account ids, dates or per-user data |
| Threshold | SQL constant inside the function (`c_min constant int := 10`), the only enforcement point. TS must not re-filter or receive raw counts |
| Cache time | TS named constant, e.g. `FAVORITE_COUNT_CACHE_SECONDS = 3600` in `src/lib/site/shop/` (types/constants file) |
| Rendering | Number formatted by locale; nothing rendered when null |

## 2. Privacy risks

| Risk | Rule |
|---|---|
| Small-base membership inference | Threshold 10 in SQL; null below. Accepted by owner |
| Differencing (count +1 after a known user favorites) | Hour-aligned snapshot (bucket = `floor(now / 3600)`), not a sliding TTL started by the first request. Residual: a 1 h step still reveals that someone in the hour acted; acceptable for a non-sensitive signal. Optional hardening (owner): show rounded buckets ("10+", "20+", "50+") |
| Threshold crossing (9 -> 10 reveals the 10th) | Accepted residual; covered by hour snapshot |
| Product id enumeration | Same null for unknown/hidden/under-threshold; `p_product` validated as uuid by zod. No oracle for product existence |
| Timing | Single indexed count via PK `(account_id, product_id)` is not optimal for per-product: add index on `product_id`. Cache hit path is constant |
| Rate limiting | Reuse `allowed()` (`src/lib/site/shop/rate-limit.ts`) per ip hash on cache miss only, e.g. 60/min; failure returns null, never an error detail |
| Individual action visible within window | Never recompute on favorite/unfavorite; no cache invalidation from `customer_favorites_set` |
| Erased accounts | Cascade delete already excludes them; reflected at next hour bucket. No extra filter needed |
| Hidden/unpublished products | Return null (filter above). Product page already gated by `shop_product` |
| Heart state | Count never sent with `customer_favorites_ids`; separate request |

## 3. Caching

| Item | Rule |
|---|---|
| Where | Separate GET server function (`getProductFavoriteCount`). Not inside `shop_product` or the shared product payload |
| Headers | `Cache-Control: public, max-age=<seconds to next hour>, s-maxage=<same>`; no `Vary: Cookie`; no `Set-Cookie`; do not call `readAccountToken` or `markNoStore` |
| Alternative | In-memory TTL map on the Worker keyed by `productId:hourBucket`, bounded size (LRU) to avoid memory growth from random uuids |
| Poisoning | Response depends only on validated `productId` and the DB. Cache key = path + `productId` only; reject extra query params; no header- or cookie-derived content; unknown ids return null and are not stored in the in-memory map (or stored with the bounded LRU) |

## 4. Production state

Applied: yes (verified read-only). Table and functions present.

## 5. Verdict

**Approve with changes.** Must-fix:

1. Threshold enforced in SQL only; null for below threshold and for unknown/hidden products.
2. `service_role` only grants; no direct table grant.
3. Index `customer_favorites (product_id)` in a new migration.
4. Hour-aligned cache, separate GET function, public cache headers, no cookies read or set.
5. Rate limit on cache miss; no error detail to the client.
6. No cache invalidation on favorite changes.
7. Named constants for threshold (SQL) and cache seconds (TS).
8. `check:consistency` and the function test (null under 10, null for inactive, 10 at 10).
