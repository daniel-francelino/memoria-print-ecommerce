# Account required to buy (plan)

Status: proposal, owner decision taken (buy only with an account; guests may browse and fill the bag) · Zone: critical (checkout, customer data) · Date: 2026-12-10

## 1. Current state (verified)

| Topic | Fact | Evidence |
|---|---|---|
| Cart identity | Cookie token (`__Host-mp_cart` in prod, httpOnly, lax), only its SHA-256 stored | `cart-cookie.ts:10,33-48`, `shop_tables.sql:153-166` |
| Cart vs customer | `shop_carts` has no customer/account column; no merge exists | `shop_tables.sql:153-166` |
| Cart SQL | All `shop_cart_*` resolve by `shop_cart_load(token_hash)`; token hash immutable; items hold `added_price_*` display snapshot only; add re-prices server-side | `20270104000100_shop_cart.sql:9-21,113-148`, `shop_tables.sql:169-180,198-205` |
| Checkout | `startCheckout` needs only the cart cookie; no session read | `checkout.functions.ts:68-106` |
| Checkout SQL | `shop_checkout_begin` (last: `20270209000300`) service_role only; `shop_checkouts` has `customer_email/name/phone`, no account column | `shop_tables.sql:234-290` |
| Order creation | Settle creates a new CRM `customers` row per checkout from checkout data; untouched by this plan | `20270106000100_shop_checkout_settle.sql:90-102` |
| Accounts | `customer_accounts` (email_norm), sessions by token hash; account created on first verified code; `newAccount` flag | `20270202000100_...tables.sql:19-35,97-118`, `20270202000400_...hardening.sql:252-320` |
| Account cookie | `__Host-mp_account`, httpOnly, lax; verify rotates token and revokes previous | `account-cookie.ts:9-29`, `account.ts:279-312` |
| Auth methods | Email code (also sign-up), password (set after code), Google (+ email-code link when email already has an account) | `account.functions.ts`, `account-google.functions.ts`, `account-google.ts:49` |
| Order-to-account link | By verified e-mail only: `lower(shop_checkouts.customer_email) = email_norm`; typed e-mail is free text | `20270202000500_customer_account_orders.sql:2-3,58-60` |
| returnTo | Allow-list is account paths only; `/pt/pagamento` is explicitly rejected by tests | `account-paths.ts:20-35`, `account-paths.test.ts` |
| Google | `returnTo` is lost: callback always goes to `accountRootPath` | `account-google.ts:49`, `account-google-server.server.ts:117-125` |
| Guest track | `/track` number + e-mail + code; `ClaimCta` on thanks page | `tracking.functions.ts`, `thanks.tsx:37`, `claim-cta.tsx` |
| Checkout prefill | Already loads saved addresses when signed in | `checkout.tsx:44-50` |
| Bag UI | "Continuar" is a plain `<a href={checkoutPath}>` | `bag.tsx:66,196,225`, `bag-drawer.tsx:260` |
| ERP payment links / POS | No payment-link code exists yet (roadmap US2.1, Phase 2); would use orders/receivables, not `shop_carts`. POS uses `pos_sales`. Out of scope | grep `src`; `ecommerce-roadmap.md:358` |
| Tests | Vitest for account/checkout/cart pure logic; SQL scenarios in `supabase/tests/L28-L33, L65-L70, L76-L97` | `src/lib/site/shop/*.test.ts` |

## 2. Decisions

1. **Page redirect, not modal.** Every auth method is already a routed multi-step flow with `returnTo`, session-storage email, resend cooldown and a full-page Google redirect. A modal would duplicate it, lose state when the user switches to the mail app, and still leave the page for Google. Pages reuse guards, a11y and tests.
2. **Gate = server first.** Route guard on `/checkout` (UX) plus SQL-enforced account on every new `shop_checkouts` row (security).
3. **One cart per account**, claimed from the guest cart, merged in SQL.
4. Order e-mail is forced to the account's verified e-mail (no free-text e-mail at checkout).
5. Keep `/track` and e-mail-match history for old guest orders; no backfill.
6. Password stays optional (code and Google are the primary paths).

## 3. Target flow

1. Guest browses, adds to bag (unchanged, cookie cart, no account).
2. "Continuar" goes to `/{lang}/pagamento`. `beforeLoad` calls `getAccountSession`; signed out redirects to `/{lang}/conta/entrar?returnTo=/{lang}/pagamento` (banner: account needed, bag kept). Same language by path; market/currency live in the cart, which survives.
3. Methods: **email code** (verify creates the account if new; lands on returnTo, no password step), **password** (existing accounts), **Google** (new `next` field in the signed OAuth cookie carries returnTo; on e-mail clash the existing link step also keeps it). Sign-up page `/conta/criar` takes the same `returnTo`. Informational terms/privacy line (no extra checkbox; checkout still records terms acceptance); jurist to confirm.
4. After a successful auth the server calls `claim` (idempotent). Also called again inside `startCheckout`, so correctness never depends on a hook.
5. Checkout page shows merge notice if lines were merged or dropped; e-mail read-only; saved addresses prefill.
6. `startCheckout` runs: session required, claim, begin (account-bound), Stripe session, redirect. Webhook/settle unchanged.

Edge cases: slow e-mail uses the existing 60 s resend, "change e-mail", plus Google/password alternatives and the server cart persists for `cart_ttl_days`, so the shopper can return later. Expired code (10 min) gives the generic invalid message, request again. Abandoned sign-up creates nothing (account only on successful verify). Session expiring mid-checkout makes `startCheckout` return `account_required` and the client goes back to sign-in with returnTo.

## 4. Cart claim (SQL)

`shop_cart_claim(p_token_hash, p_session_hash, p_new_token_hash)` service_role only:

- Account from `customer_session_account(p_session_hash)`; null raises `account_required`. Advisory xact lock per account, then `FOR UPDATE` on carts in id order.
- Already `account_id = account`: no-op (idempotent). Owned by another account (shared device): ignore guest cart, treat as none.
- **Survivor = guest cart G if it has lines, else the account cart A.** G gets `account_id`. A's `token_hash` and existing handles become handles of G; A is deleted.
- Same market: sum quantities per variant, cap at `shop_settings.max_quantity_per_item` (CART_MAX_QUANTITY, 999 hard), respect `max_cart_lines`; overflow dropped. Different market: A's lines dropped. Every merged line is re-priced with `shop_variant_public_price` and `added_price_*` rewritten; unavailable lines dropped. Only variant+quantity are read from rows; nothing comes from the client. Returns cart view plus `{merged, dropped}`.
- No cookie cart but account cart exists: attach `p_new_token_hash` as handle of A; server sets the cookie.
- New table `shop_cart_handles(token_hash pk, cart_id fk cascade)` (cap 20 per cart); `shop_cart_load` falls back to it. Gives two-device convergence without token rotation (tokens are immutable by trigger).
- Guard trigger allows `account_id` null to value only; partial unique index `shop_carts(account_id) where account_id is not null`; FK `on delete cascade` (account erasure).
- Sign-out also clears the cart cookie (new user on same device sees nothing).

## 5. Server enforcement

- Migration 2: `shop_checkouts.account_id uuid references customer_accounts on delete set null` (nullable for history), BEFORE INSERT trigger: takes value from transaction-local `app.checkout_account`, raises `account_required` if absent. Direct calls to `shop_checkout_begin` therefore fail even from service_role.
- New wrapper `shop_checkout_begin_account(p_session_hash, ...same args)`: resolves account, requires `cart.account_id = account`, overrides `customer.email` with `email_norm`, sets the setting, calls the existing begin, and on replay verifies the row's account. Revoke from public/anon/authenticated; grant service_role.
- `checkout.functions.ts`: read `readAccountToken()`; missing returns `account_required` (add to `ErrorCode`, `server-utils.ts:11`). No session means no checkout row, no Stripe session. Same-origin, rate limits, idempotency key unchanged.
- Webhook and `shop_checkout_settle`: no change (they only read the checkout). Idempotency rules intact.
- Account reads (orders list/detail, invoices, cancel, reorder, support, export, erasure): match `c.account_id = v_account OR (c.account_id IS NULL AND lower(c.customer_email) = v_email)`. Locate latest definitions with `grep customer_email supabase/migrations`.

## 6. Security and privacy

- Session fixation: verify issues a fresh token and revokes the previous one (exists). Cart cookie independent; `__Host-` prefix blocks cookie planting from subdomains.
- CSRF: lax cookies plus `isSameOrigin` on every POST, claim runs only inside server handlers.
- Rate limits: existing per IP / per e-mail / global (`account.ts:34-41`). The global 600 requests/hour cap now protects revenue: review and alert.
- Enumeration: unchanged (sign-in and sign-up are the same code request, generic messages).
- returnTo: extend `safeReturnTo` to accept exactly `checkoutPath(lang)` for the 3 languages (no query, no other store path); move `/pt/pagamento` from reject to accept in tests; the Google cookie is HMAC-signed and the value is re-validated on read; `state` validation unchanged.
- Minimization: account stores only e-mail; checkout e-mail forced to it; no card data anywhere; erasure must null `account_id` (data-integrity-auditor).
- Rare risk: attacker with a planted cart could inject lines into a victim bag; low impact (re-priced server side, victim reviews, `__Host-` blocks it).

## 7. UX

- Sign-in page with a checkout context banner; bag button unchanged (optional helper text "precisa de uma conta, leva 1 minuto", coordinate with the developer restyling `bag.tsx`, `cart-line.tsx`, `order-summary.tsx`; no change to them is required).
- Header cart icon and bag show items for guests as today; account icon already links to sign-in.
- Keys under `shop-texts.ts` (pt-PT, en, es): `checkoutGate.{heading, lead, bagKept, termsNote}`, `checkoutGate.{mergedNotice, droppedNotice}`, `errors.accountRequired`, checkout e-mail "from your account" hint, thanks/track copy update. Remove `ClaimCta` from thanks for signed-in users (already hidden) and replace its text with "your orders are in your account".
- States: loading (redirect is SSR), error (code/network, existing), empty cart (unchanged). A11y: page flow keeps WCAG 2.1 AA behaviour already present (focus, labels, live regions); banner uses `role="status"`; no focus trap needed.
- Analytics: add-to-bag unchanged. "Checkout started" now counts signed-in shoppers only: add two aggregate server counters in `shop_analytics_daily` (`account_gate_seen`, `account_gate_done`, background write, no consent needed, same pattern as add-to-bag) so the drop at the gate is visible; update `storefront-analytics.md`.

## 8. Work packages

| WP | Scope | Files | Needs | Parallel |
|---|---|---|---|---|
| 1 | SQL cart claim, handles, `shop_cart_load` fallback | new `supabase/migrations/20270212000100_cart_account_claim.sql`; `service.server.ts` RPC names; `npm run db:types` | none | with 4 |
| 2 | SQL checkout account | new `20270212000200_checkout_requires_account.sql` (column, trigger, wrapper, account reads) | WP1 | with 4 |
| 3 | Server claim and gate | `cart-core.server.ts`, new `cart-claim.server.ts`, `cart.functions.ts` (claim fn), `checkout.functions.ts`, `checkout.ts` (rpc name, session hash), `server-utils.ts`, sign-out clears cart cookie in `account.functions.ts` | WP1, WP2 | after |
| 4 | returnTo and Google | `account-paths.ts`(+test), `account-google.ts`, `account-google.functions.ts`, `account-google-server.server.ts`, `sign-in-chooser.tsx`, `link.tsx`, `account-public-guard.ts` | none | with 1 |
| 5 | UI | `(site)/_store/$lang/checkout.tsx` (beforeLoad), sign-in/sign-up routes (banner), `checkout-form.tsx` (e-mail read-only), `thanks.tsx`, `shop-texts.ts` (3 languages), optional bag helper text | WP3, WP4 | after |
| 6 | Analytics counters (optional) | new migration, `analytics.server.ts`, doc | WP1 | with 5 |
| 7 | Docs | `docs/modulos/vendas.md`, `pagamentos.md`, ecommerce doc section 14, this file | all | last |

Reviewers: `code-reviewer` on all; `security-analyst` on 1-4; `ecommerce-integrations` on 2-3 (begin, Stripe, idempotency); `data-integrity-auditor` on 1, 2 and the account read changes.

## 9. Tests

SQL (rolled-back transactions, new `supabase/tests/L98.sql` or next free): claim adopt; claim merge same market (sum, cap, line cap); different market; unavailable and re-priced line; idempotent second call; other-account-owned cart; two handles converge; expired cart; unique index race; begin without session or GUC raises `account_required`; wrapper replay same account OK, other account fails; e-mail override; legacy NULL-account order still visible by e-mail; Stripe settle on an account checkout unchanged. Update L31/L95-L97 that call `shop_checkout_begin` directly.
Vitest: `safeReturnTo` accept/reject matrix; Google cookie returnTo round trip and tamper; `startCheckout` without session; claim wrapper outcome mapping; checkout e-mail override; guard redirect decision (pure function).
Browser: guest add, continue, sign up by code, land on checkout same language/currency, bag intact; Google path; password path; slow code and resend; expired code; two browsers merge; sign-out then new user sees empty bag; direct POST to `startCheckout` signed out; keyboard and screen-reader pass; pt/en/es.

## 10. Risks

- Conversion drop at the gate. Mitigate: code or Google in under a minute, bag preserved, exact return, funnel counters.
- E-mail delivery becomes revenue-critical (code via `email_jobs`): monitor queue latency, keep Google/password alternatives, support link on the gate.
- Global code cap (600/h) can block sales at peaks.
- Support: users who cannot receive codes.

## 11. Owner decisions still needed

1. Keep `/track` for old guest orders and e-mail-linked history (recommended: keep, demote).
2. Force order e-mail to the account e-mail (recommended: yes).
3. Admin-created payment links stay account-free (recommended: yes, not built yet, separate path).
4. Terms/privacy wording at sign-up (jurist).
5. Raise the global code-request cap?
6. Later: merge CRM `customers` rows per account (settle creates one per order today).

## 12. Implementation status (TypeScript/UI, after review fixes)

Implemented: claim after every sign-in path (code, password, Google callback, Google link verify) and on checkout mount; `startCheckout` limits per IP, per account (session hash) before the claim, then per account cart (no cart id is exposed, key = session hash + market); claim that merged or dropped items fails with `cart_changed` so the shopper re-confirms on the refreshed summary; submit blocked until the mount claim settles; localised pt-PT/en/es texts for `account_required`, `cart_not_claimed`, `cart_handle_limit`, `cart_token_conflict`, `cart_changed`, `checkout_in_progress`; code-request and Google start/callback global caps now count only requests that passed per-IP, per-/64 and (code) per-e-mail limits, so one IP cannot exhaust them.

Accepted risks and limits:
- The bag stays readable by cookie after the session expires without sign-out.
- The claim does not rotate the cart token (`__Host-` cookie mitigates in production).
- A checkout in `processing` blocks the claim until settled.
- Erasure leaves e-mail-based order visibility as before.
- Known limitation: the merged/dropped notice rarely shows, because the sign-in claim discards the counts. The counts are not passed through on purpose.
