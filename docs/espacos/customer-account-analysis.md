# Customer account: analysis and options

> Status: superseded by `customer-account-architecture.md`. Owner chose a separate customer identity (option c) with multiple credentials (e-mail code, password, Google); server side is implemented (PR1-PR5, PR7-PR9, reviewed in `docs/auditorias/customer-account-slice*-*.md`), UI in progress. Sections below are the original analysis, kept as history. Open decisions: architecture section 10.
> Evidence labels: **[code]** verified in repository files; **[hypothesis]** not verified; **[confirmar]** must be checked in the target environment.

## 1. Need and current coverage

**[code]** The shop (`src/routes/(site)/shop/`: cart, checkout, thanks, track) has no customer login. The only login is the team login (`src/lib/shared/auth/login.functions.ts`, public `/admin/register`).

**[code]** Guest purchase already exists in the data model:
- `shop_checkouts.customer_email` and `customers.email_norm` identify the buyer by e-mail (`20270102000100_shop_tables.sql`, `20270105000100_shop_checkout.sql`). There is no `user_id` in `customers` and no link to `auth.users`.
- Tracking without login: `shop_tracking_request` / `shop_tracking_verify` send a one-time code to the order e-mail, with hash, expiry, attempt limits and daily failure caps (`20270108000100_shop_tracking.sql`).
- ERP order portal with password (`/o/$token`, `order_portal_links`, `20261012001300_order_portal_password.sql`) for custom orders.

**[code] Gap:** `src/lib/site/shop/tracking.functions.ts` has no e-mail enqueue. The migration comment says the tracking code e-mail still has to be wired. Without it, the guest recovery path (track an order) does not reach the buyer. **[confirmar]** whether this was wired after the last reviewed commit.

**Problems a customer account would solve** (mostly hypotheses; no user research in the repository):
- Order history and repeat purchase without typing the e-mail and waiting for a code. **[hypothesis]**
- Less friction for Gelato reprints, returns and custom-order follow-up, which already need a link per order. **[hypothesis]**
- Stored address and preferences for returning buyers. **[hypothesis]**
- Consent and data-rights handling tied to one identity (access, erasure). **[code]** Clientes module says erasure has no procedure yet (`docs/modulos/clientes.md` §111).

**What the guest model already covers:** purchase, payment, order tracking, custom-order portal, cancellation by the team. It does not cover: list of past orders, self-service erasure, or login-free repeat purchase.

## 2. Critical constraint: team identity is shared

**[code]** `handle_new_user` (`supabase/migrations/20261005000000_auth_profiles.sql`) creates a `profiles` row for **every** `auth.users` insert, with `status = 'pending'`. Consequences if customers use the same Auth project:
- Customer accounts appear in the team approval queue (`users.view`, pending counter, `users.approve`). Approvers could approve a customer and grant an ERP role by mistake.
- Customers would share the public registration and login surface with the team (`/admin/register`, `/admin/login`).
- `email_for_username` is callable with the public key (known limitation, `docs/fundacoes/authentication.md` §202). The default username is derived from the e-mail local part, so customer e-mails could be exposed the same way.
- Current protection holds: `is_approved()` / `has_action()` require an approved profile, so a pending customer reads nothing from the ERP. Any future customer RLS policy (own orders) must be scoped to `auth.uid()` and must not widen `has_action`.
- Changing `handle_new_user` requires a **new** migration (never edit applied ones, CLAUDE.md §3).

**Options to separate identities** (technical choice belongs to the software architect; listed for scope only):
- (a) Same `auth.users` with a discriminator (role/metadata) and a new trigger rule. Lowest infra cost; highest risk of mixing team and customer data, and of the approval queue listing customers unless filtered.
- (b) Separate Supabase project for the storefront. Strongest isolation; two projects to operate, sync of order data needed.
- (c) Customer identity in a dedicated table, with e-mail one-time codes issued and verified by the server (no Supabase team auth). Full control of session and rate limits; more custom security code to review.

## 3. Options

| Option | Pros | Cons | Relative effort | Main risks |
|---|---|---|---|---|
| **0. Guest only + e-mail tracking code** (current plan) | Already built; no new identity; no password support; smallest privacy footprint | No history; code e-mail must be wired and delivered; repeat buyers retype data | Low (finish e-mail wiring) | Deliverability and spam folder; support requests to find an order |
| **1. Passwordless login (e-mail one-time code or magic link)** | No password to store or reset; reuses e-mail verification; fits the e-mail codes already designed | Depends on e-mail; needs a separate identity (section 2); session handling on the storefront | Medium | Account takeover if e-mail is compromised; code abuse; enumeration (must answer the same for known and unknown e-mails) |
| **2. Account with password** | Familiar; works without e-mail every time | Password storage and reset, lockouts, breach handling, more support load | Medium-high | Credential stuffing; RGPD/LGPD obligations on credentials; reset-flow abuse |
| **3. Social login (Google, Apple, Facebook)** | Fast sign-in | Third-party dependency and data sharing; policy text; not all buyers have accounts | Medium-high | Privacy scope creep; conflicts with brand tone and consent text |

## 4. Recommendation and MVP

**Recommendation (for the owner to confirm):**
1. Keep guest checkout as the default. Do not change the checkout or payment path for this feature.
2. Finish the e-mail tracking code first (already the plan), so every guest can track an order.
3. Consider option 1 (passwordless) only after the shop opens and the tracking e-mail works, and only with an identity separate from team accounts. Do not create customer rows in the team's `auth.users` without an architect-approved design.

**MVP (only if the owner approves a customer login):**

| ID | User story | Acceptance criteria |
|---|---|---|
| CA-1 | As a buyer, I can ask for a sign-in code by e-mail. | The answer is identical for known and unknown e-mails. Code expires within a value the owner sets. Limited attempts per e-mail and per IP. Only a hash of the code is stored. |
| CA-2 | As a buyer, I can see my orders after signing in. | List shows only orders whose verified e-mail matches the session. No prices recalculated in the browser; values come from the server snapshot. No internal fields (costs, margin, notes, supplier, stock). |
| CA-3 | As a buyer, I can open one order and see the same status as the track page. | Reuses the tracking view model. Same wording as the existing track page. |
| CA-4 | As a buyer, I can sign out. | Server session ends; a reload of a protected page redirects to sign-in. |
| CA-5 | As a buyer, I can request erasure of my account. | Login identity removed; personal data erased or anonymised except records the owner's accountant requires (retention defined by the owner). Confirmation shown. |
| CA-6 | As a team member, customer accounts never appear in the team approval queue or pending counter. | Verified with an approver account: `/admin` users list and pending counter show no customer. |
| CA-7 | As a team member, customer sessions have no ERP access. | Customer session calling any ERP server function or RLS-protected table gets no data (tested with the public key and a customer session). |
| CA-8 | As a buyer, guest checkout still works without signing in. | Existing checkout tests stay green; no change to checkout input or server recalculation. |

Out of scope for the MVP: social login, address book, saved payment methods (not allowed: no card data on server or database, CLAUDE.md §4), marketing preferences, loyalty.

## 5. Decisions for the product owner

1. Do we need customer accounts in the first release, or only after the shop opens in at least one market?
2. Which benefit justifies them: order history, faster repeat purchase, custom-order follow-up, or something else?
3. If accounts exist, which login method: e-mail code, password, or both? (Social login out of MVP?)
4. Is the e-mail tracking code (guest) the accepted fallback if accounts are not built?
5. Retention: how long to keep an inactive account, and what is kept after erasure (orders, invoices, payments)?
6. Consent text: is it in Portuguese (Portugal/EU, RGPD) only, or also Brazil (LGPD)? This changes the legal text.
7. Who answers account support requests (recovery, erasure, wrong e-mail), and within which deadline?
8. Should custom-order chat and the `/o/$token` portal be reachable from an account, or stay link-based?
9. Accept that customer identity is kept separate from team logins, even if that costs more infrastructure?

## 6. Dependencies and critical zones

- **Dependencies:** shop open in at least one market (`docs/espacos/ecommerce-gelato-pagamentos.md` §10); tracking e-mail wired and delivered; CMS finished before the public site uses it (CLAUDE.md §1); legal terms and privacy policy published (`shop_terms_public`).
- **Critical zone - customer data (CLAUDE.md §4):** new identity, sessions, RLS for customer reads, erasure. Review: `security-analyst`; `data-integrity-auditor` for erasure and order linkage.
- **Critical zone - checkout/price (only if checkout is touched):** account must not supply prices, totals or customer fields that bypass server recalculation. Review: `ecommerce-integrations`, `financial-auditor`.
- **Auth configuration [confirmar]:** e-mail confirmation, rate limits, SMTP sender and CAPTCHA on sign-up must be checked in the Supabase project (`docs/fundacoes/authentication.md` checklist).
- **Business and legal:** consent, retention and tax-related records need `business-analyst` input and the owner's accountant. Do not decide these in code.
- **UX:** account screens and copy in pt-BR (brand tone) - `ux-ui-designer`.
- **Schema and permissions:** any new table, trigger change or `actions` entry needs a new migration and `npm run check:consistency`; new actions are not auto-assigned to roles (`docs/fundacoes/roles-and-actions.md`).
- **Not verified here:** whether the team Auth migrations are applied in any remote project; no runtime test was executed for this analysis.
