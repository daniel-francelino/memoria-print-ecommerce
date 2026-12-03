# Customer account slice 3 (PR5, PR7, PR8, PR9): data-integrity audit

Scope: `supabase/migrations/20270202000500..000800`, `supabase/tests/L68-L71.sql`, `src/lib/site/shop/account/account-{erase,email-change,google,orders}.ts`. Spec: `docs/espacos/customer-account-architecture.md`. Read-only review. Two-session experiments ran only in the `memoria-print-test-db` container.

## Findings (by severity)

### M1 (Medium): a Google sign-in can open a session after Google is unlinked or the other sessions are revoked
The linked-sub branch of `customer_oauth_complete` (000600, lines 135-152) takes the advisory lock on the **Google** e-mail. It does not take the lock on the linked account's e-mail. The two can differ: the settings link flow accepts any Google e-mail, and either side can change its e-mail later. `customer_credential_remove`, `customer_email_change_confirm`, `customer_sessions_revoke_others` and `customer_account_erase` all lock the **account** e-mail, so they do not serialise with this branch. `v_linked` is read before the credential row is touched, and the `update ... last_used_at` result is not checked.

Evidence (experiment A): S1 ran `customer_credential_remove(tok, 'oauth_google')` and held its transaction open for 3 s. S2 ran `customer_oauth_complete` for the same sub with a different Google e-mail. S2 blocked on the credential row and, once S1 committed, still returned `signed_in`. Final state: the account had only `email_code`, a `credential_removed` event, and a **live `oauth_google` session created after the unlink**. That breaks the spec 3.1 invariant that removing a credential revokes the other sessions.
Fix: in the linked branch, run `update customer_credentials ... returning` (or `select ... for update`) and return `invalid` when no row is found. Better still, also lock the linked account's e-mail, taking both locks in sorted order as the e-mail change does.

### L1 (Low): erase and Google sign-in by sub take row locks in opposite orders, so one of them can deadlock
The sign-in path locks the `customer_credentials` row first and then the `customer_accounts` row (inside `customer_session_open`). `customer_account_erase` deletes the `customer_accounts` row first and then the credentials through the cascade. M1 explains why no advisory lock separates the two.
Evidence:
- Experiment C (emulated interleaving, same statements and order as the function): `deadlock detected`, with the sign-in side aborted.
- Experiment B (real functions): erase committed first and the sign-in failed with an FK violation on `customer_sessions_account_id_fkey`.

No corrupt state in either case: the FK and the transaction rollback hold. The cost is a raw 500 that the TS turns into a generic error. The M1 fix (lock the account e-mail in sorted order) removes this too.

### L2 (Low): concurrent credential inserts for the same Google sub raise an unhandled `unique_violation`
This happens when the link intent on account A runs at the same time as the sign-in new-account path, or `customer_google_link_verify`, for the same sub. Each holds a different advisory lock.
Evidence (experiment E): the link won. The sign-in got `duplicate key ... customer_credentials_identifier_uniq`, and its whole transaction rolled back, with no orphan account. Integrity is enforced by the unique index. The answer is an exception instead of `invalid`, and the TS `catch` maps it to a generic error. Optionally, wrap these inserts in `exception when unique_violation then return invalid`.

### L3 (Low): erase does not remove all copies of the e-mail
- `jobs.payload` keeps the e-mail in earlier queued or sent mails. Erase also queues a new `account_erased` mail to the plain address. Removal depends on payload redaction after send; I did not verify that it covers every template.
- `site_custom_requests.email/name/phone`, `customers` (the ERP fiche) and `shop_checkouts` are untouched. That matches spec 7.2 (a legal decision), but the S14 copy must list them as kept.
- Newsletter deletion runs through dynamic SQL guarded by `to_regclass('public.newsletter_subscribers')`. The table does not exist yet (checked in the DB), so this is a no-op today. If the future table names its column anything other than `email_norm`, every erase will fail at runtime, and `check:consistency` and the typecheck will not catch it. Replace it with static SQL in the newsletter migration through a new `create or replace`, plus a test.

### I1 (Info): the tombstone HMAC is computed in the app from `view.email`, which is read before the RPC
SQL cannot check that the HMAC matches the e-mail it erases. In practice the e-mail cannot change under a still-valid token: the e-mail change rotates the acting session and revokes the others, so the erase RPC with the old token gets `invalid`. Accepted.

### I2 (Info): `customer_email_change_*` reads the session e-mail before taking its locks
If the account e-mail changes between that read and `customer_session_guard`, the guard takes a third advisory lock out of order before it rejects (`email <> v_old`). This is theoretical, and Postgres would detect any resulting deadlock.

### I3 (Info): the orders-list query depends on the planner choosing `shop_checkouts_email_idx`
The current plan starts from the e-mail index and is good on test data (5 orders). Re-check `EXPLAIN` on production-size data. The `exists` form could degrade into a scan of `orders`.

## Verified correct (with evidence)
- **Two accounts racing for one address (PR8):** experiment D. A and B confirmed changes to C concurrently. The sorted locks serialised them: A got `ok` (version 2) and B got `invalid`. B's code was burned and B's session was not rotated. The `unique_violation` guard is defense in depth; every path that creates an account (`login_verify`, `oauth_complete`) or changes an e-mail takes `customer_account_lock(email)` first. The sorted (`collate "C"`) order means opposite swaps cannot deadlock.
- **E-mail change side effects:** the notice goes to the old address (it is written before the update, inside the subtransaction); `version`+1; all live codes of the old address are burned, including `link_google` and `reset`; the other sessions are revoked; the current token is rotated with a 10 s grace (L70). After the change, orders follow the new e-mail, as documented in spec 2.2.
- **Erase vs in-flight code sign-in on the same e-mail (PR9):** experiment F. The verify waited on the advisory lock and then got `invalid`, because the codes were deleted. No account was re-created.
- **Cascade vs `customer_credential_delete_guard`:** during the cascade the parent row is gone, so the guard lets the `email_code` row go (L71 plus experiments B and F).
- **Erase leaves orders, payments and checkouts untouched:** confirmed; there is no FK from `customer_*` to `orders`, `payments`, `customers` or `shop_checkouts`. The tombstone is HMAC only, and a repeated erase is an `invalid` no-op (L71).
- **Retention hook (`customer_pii_anonymise_due`):** it is off while `pii_retention_months` is null. It references `return_requests.state`, `payment_refunds.receivable_id/state`, `payment_disputes.payment_id/state`, `payments.receivable_id` and `receivables.order_id/sale_id`. Plpgsql only resolves these when the hook actually runs, so I have not proven them against the schema; see "Not checked". It never touches `payments` or `shop_checkouts`. Two items need an owner decision before enabling it: it overlaps with the older `pii_retention_days`, and `status = 'archived'` must be a valid `customers.status`.
- **PR5 order linkage:** `order_id` is set only at settle (paid), so abandoned checkouts are never listed. `shop_checkouts_order_uniq` guarantees one checkout per order. The `customer_email` check constraint forbids whitespace, so comparing with `lower()` is enough. The keyset cursor round-trips microsecond precision and breaks ties by id. A foreign order and an unknown order give the same `not_found`.
- **Migration chain:** 000500-000800 contain no `create or replace`. In the DB, the 000400 fixes are live: `via_reset` in `login_verify`, `password_set` and `credential_remove`; `rotated` in `session_get`; event retention in `auth_purge`. The new `customer_session_keep_one` and `customer_session_open` duplicate the 000400 rotation and insert logic consistently.

## Recommended regression tests (two-session, isolated DB)
1. M1: hold `customer_credential_remove(oauth_google)` open, then run `customer_oauth_complete` for the same sub with a different Google e-mail. Expect `invalid` and no new session.
2. The same with `customer_sessions_revoke_others` and `customer_email_change_confirm`. Expect no session for the account created after the revoke, other than through a still-linked credential.
3. Erase vs Google sign-in by sub. Expect no deadlock or FK exception, just a clean `invalid`.
4. Link intent vs new-account sign-in for the same sub. Expect one winner and `invalid` (not an exception) for the loser.
5. Two accounts confirming the same new e-mail, plus swaps A to B and B to A. Expect one `ok` (or none) and no deadlock (keep experiment D as a script).
6. Erase vs `customer_login_verify` and `customer_google_link_verify` on the same e-mail.
7. Newsletter erase: once the table exists, erase removes its rows. Assert that the column name matches.
8. Retention hook: with `pii_retention_months` set, on fixtures with an open return, refund or dispute (skipped) and a closed old order (anonymised). This also proves the column references.

## Not checked
- Running `customer_pii_anonymise_due` with the setting on, which would validate its column references and the `customers.status` value.
- Coverage of `jobs` payload redaction for `account_security_notice` and `account_erased`.
- L68 and L69 content in detail. They pass per the coordinator; I did not read them.
- Line-by-line review of `account-sessions.ts`, `account-orders.ts` and the Google cookie handling. That is the security-analyst's scope.
- Performance on realistic volumes.

## Test-container cleanup
I deleted all throwaway `audit-*` rows: accounts (credentials, sessions and events by cascade), codes, flows and tombstones. **Five `jobs` rows** (security-notice mails queued to `audit-*@example.test`) remain, because `jobs` deletes are blocked by the `gateway_block_change` trigger (`gateway_record_immutable`). They exist only in the disposable test container.

## Verdict
**Conditionally acceptable.** No path corrupts or loses order or payment data. Uniqueness and FKs hold under every race I tried, and the e-mail-change and erase locking does what the spec says. Fix **M1** before release: it lets a Google session survive an unlink or a revoke of the other sessions. L1 and L2 can go in the same patch (lock the account e-mail in sorted order, check the update result, catch `unique_violation`). Make the L3 newsletter dynamic SQL static before the newsletter ships.
