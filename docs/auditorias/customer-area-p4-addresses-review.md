# Customer area P4 (saved addresses) - security and data-integrity review

Scope: uncommitted P4 (F10/F23). Read-only static review. Nothing was executed: migration not applied, tests/lint/typecheck not run.

## Verdict

**No blocking findings.** Safe to apply the migration to a test database and proceed to the checklist below. Five non-blocking items.

## Controls verified

| Control | Result | Evidence |
|---|---|---|
| Table closure | OK. RLS on, no policy, `revoke all` from public, anon, authenticated, service_role. | `20270202001200_customer_addresses.sql:44-45` |
| Internal helpers not callable | OK. `customer_address_normalise` and `customer_address_json` revoked from public, anon, authenticated, service_role; never granted. Only the 4 public functions are granted, to service_role only. | `:193-202` |
| Account from token hash only | OK. `v_account := customer_session_account(p_token_hash)` in all four; no account id param; TS sends `p_token_hash` plus id/version/address only. Session check covers revoked, idle, absolute expiry and `status='active'`. | `:107,123,148,181`; `account-addresses.ts:94-97,115-118` |
| Update/delete scoped | OK. `where id = p_id and account_id = v_account`. | `:167,189` |
| No foreign-id oracle | OK. Foreign id on update answers `not_found`; `conflict` only when the row belongs to the caller; delete always `ok`. UUIDs are random. | `:172-175,189-190` |
| Cap of 5 under concurrency | OK. `for update` on the account row before `count(*)`, so two creates serialize; second sees 5 and answers `limit`. A create racing erase fails on the FK (no orphan). | `:134-136` |
| Optimistic lock | OK. `version = p_version` in the update, `version + 1`, CHECK `version >= 1`; zod caps version 1..1,000,000. | `:166-167,39`; `account-addresses-types.ts:54` |
| Cascade on erase | OK. FK `on delete cascade`; the only account delete is in `customer_account_erase` (`000800:46`, current version `000900:354`), which is unedited. No other path deletes `customer_accounts`. | `:19` |
| No FK from orders; past orders unaffected | OK. Nothing references `customer_addresses`; no function reads or writes cart, checkout, order or payment. Repo grep: only the address files, `account-nav`, `service.server.ts` and `query-keys.ts` mention it. A saved address cannot reach checkout/cart/payment code. | `:11-14`; grep |
| SQL vs `shop_checkout_begin` ship_to | OK. Same type checks, same trimmed bounds (120/120/80/20/120/80), same `[[:cntrl:]]` refusal over the same fields (plus label). No NULL hole in the OR chain (all operands are guarded non-null before use). | `:54-73` vs `20270105000100_shop_checkout.sql:151-166` |
| CHECK constraints vs normaliser vs zod | Consistent. Label 1..40 (empty becomes NULL), line2/region empty becomes NULL, country `^[A-Z]{2}$` stored upper (normaliser accepts `[A-Za-z]{2}`, upper-cases). Zod is equal or stricter (UTF-16 length, Unicode trim, country regex added). | `:31-38,75-86`; `account-addresses-types.ts:38-49` |
| Zod on rows read back | OK. `accountAddressSchema` is `.strict()`; test covers an extra `accountId` field failing closed. Create/update answers parsed through a union; unknown status fails to generic. | `account-addresses-types.ts:62-97`; `test:116-122` |
| Same-origin, no-store, rate limit | OK. `markNoStore()` first, `isSameOrigin()` + client IP required, per-IP 240 reads / 60 writes per hour, fail closed. | `account-addresses.functions.ts:36-82`; `account-addresses.ts:23-27,46-55` |
| No PII in logs/errors | OK. Every catch discards the error and logs a constant reason; Supabase `result.error.message` (from `serviceRpc`) is thrown but never logged here; user-facing messages are constants. Test throws an address-bearing error and checks only the fixed reason. | `account-addresses.ts:100-102,120-122`; `service.server.ts:206-212` |
| Sign-out cache cleanup | OK for the nav sign-out; list query uses `gcTime: 0`. See N2 for other paths. | `account-nav.tsx:43-46`; `addresses-list.tsx:70` |
| Retention/minimisation wording | OK. Fields are the checkout minimum plus a label; copy says data is kept for the customer and removed on account deletion. | `shop-texts.ts:723-724` (pt) |
| routeTree.gen.ts | Consistent: import, route `update` (id/path `/addresses`), the three type maps, fullPaths/to/id unions, `FileRoutesByPath` entry and `_auth` children all present. | `routeTree.gen.ts:52,348,871,996,1125,1254,1379,1507,1902,2508,2521` |

## Non-blocking findings (ranked)

**N1 - Low: use `for no key update`.** `for update` on `customer_accounts` conflicts with the `FOR KEY SHARE` that child inserts (sessions, favorites) take, so address writes briefly serialize with unrelated writes. `for no key update` gives the same cap guarantee. The update function (`:162`) does not need the lock at all (it does not change the count). Same pattern as favorites. Fix needs a new migration if the file is already applied; fine to change now if it is not. Evidence: `:134,162`.

**N2 - Low: other session-ending paths do not clear the addresses cache.** `erase-account-panel` and `sessions-panel` (revoke current) do not call `removeQueries` for `AccountAddresses` (only `account-nav` does). `gcTime: 0` and the signed-out session limit exposure. Same as P0/P1 N4; fix both in one change.

**N3 - Low: control and invisible characters.** `[[:cntrl:]]` is locale dependent in PostgreSQL (the function is declared `immutable`), and zod blocks only code points below 32 and 127. C1 controls, zero-width and bidi override characters pass in both checkout and addresses. React escapes output, so no XSS; it matters later if the address is printed on labels or sent to the POD provider. Decide once for checkout and addresses together.

**N4 - Low: coupling to the checkout schema.** `accountAddressInputSchema` extends `checkoutShipToSchema`, but the table CHECKs are fixed copies. If checkout bounds change, zod follows and the CHECKs do not (a longer value would fail as a generic save error). Add a note or a `check:consistency` assertion. Country is only two letters, not an ISO list or a pilot market; harmless while there is no prefill because checkout revalidates.

**N5 - Info: rate limit is per IP only, and writes do not require step-up.** 60 writes per hour per IP; shared NAT is fine, a single session can still churn within the cap of 5. Consistent with orders and favorites. Retention for inactive accounts and export (CAP-16) are not defined; addresses are covered once those are built.

**N6 - Process: no SQL or UI tests.** `account-addresses.test.ts` mocks `rpc`; the lock, cap, ownership, cascade and grants are verified by reading only.

## Test checklist after the migration is applied (test database only)

1. Apply the migration; run `npm run check:consistency`, `npm run db:types`, `npm run typecheck`, `npm run lint`, and the Vitest file.
2. Permissions: as anon and authenticated, `select` on `customer_addresses` and `rpc` on the four public functions and on both helpers return permission denied; as service_role, direct `select`/`insert` on the table and the helpers are denied; the four public functions work.
3. Session: expired, revoked and unknown token hash answer `none` on all four; account with `status <> 'active'` answers `none`.
4. Ownership: with accounts A and B, B updates A's id (`not_found`), B deletes A's id (`ok`, A's row still exists), B lists (no A rows). Update with a stale version on own row answers `conflict`.
5. Cap: create 5 (ok), 6th answers `limit`; delete one, create succeeds; race two creates at 4 rows (one `ok`, one `limit`).
6. Version: two updates with the same version (one `ok`, one `conflict`); version increments; `updated_at` changes.
7. Validation parity: for each case below, `customer_addresses_create` answers `invalid` and the same payload gives `checkout_ship_to_invalid` in `shop_checkout_begin`: tab/newline/NUL in each field, length 121/81/21, empty name, non-string types, array body, `null` body. Also: label 41 characters, country `PRT`/`P1`/`1A`; lowercase country is stored upper case; empty line2/region/label stored as NULL; UTF-16 pairs (emoji) near the length limits.
8. CHECKs: as the table owner, an insert that bypasses the function (empty name, country `pt`, label 41) is rejected.
9. Erase: create addresses, run `customer_account_erase` (with step-up), confirm zero rows for that account and unchanged rows for others; confirm orders, payments and checkouts untouched.
10. Isolation from orders: confirm no FK points at `customer_addresses`; place a checkout, edit and delete the saved address, confirm `orders`/`shop_checkouts` ship_to is unchanged.
11. Browser: sign-in, add/edit/delete, 6th add disabled, conflict message after editing in two tabs, sign-out then back (no cached list), `Cache-Control: no-store` on the server function responses, cross-origin POST refused, rate limit message at 61 writes.
12. Logs: trigger a DB failure and confirm no name, street or token in the log output.
