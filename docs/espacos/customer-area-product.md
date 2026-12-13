# Customer area: product analysis

> Status: product backlog (CAP-IDs, features, priorities stay valid). Auth decisions are superseded: the architecture is final and multi-credential (e-mail code, password, Google; see `customer-account-architecture.md`). Server side and most account UI implemented (sign-in/up, orders, order detail, settings: language, e-mail change, sign-in methods, sessions, erasure). Also built, uncommitted and with migrations not applied: support link (mailto), data-request block, claim CTA, favorites, wishlist to bag, reorder, saved addresses (no checkout prefill), data export. Custom-order list (link-only) and checkout prefill from saved addresses also built. Newsletter consent (CAP-11) and support tickets (data requests logged as tickets, CAP-6) are also built. Not built: invoices, in-account art approval, cancellation. Phases and status: `customer-area-roadmap.md`. Date: 2026-12-03.
> Labels: **[code]** verified in repository files; **[hypothesis]** not verified, no user research exists; **[owner]** decision for the owner, recommendation given.
> Related: `customer-account-analysis.md` (CA-1..CA-8, technical options), `customer-account-architecture.md` (final auth design; CA-IDs there are not reused here). This document uses CAP-IDs.

## 0. Summary

- **[code]** Account routes and copy exist under `/account` (sign-in, sign-up, orders, order detail, settings). Guest checkout, guest tracking by code and the custom-order portal (`/o/$token`) still work without an account.
- Accounts are worth building only once the shop sells in at least one market and guest tracking e-mail works. Before that there are no orders to show.
- MVP account = sign in/out, order list and detail (reusing the tracking view), support link, language preference, and a documented data request path. Everything that changes money, stock or cart stays for "next".
- Checkout, prices and payment are not changed by any feature here. Reorder and wishlist add to bag only through the existing server-validated cart functions.

## 1. Current state

### 1.1 Evidence

| Area | State | Evidence |
|---|---|---|
| Site routes | Bag, checkout, thanks, track, collection, product, plus `account/` (sign-in, sign-up, forgot/reset password, Google link, orders list and detail, settings: language, e-mail, sessions, delete). No favorites route | **[code]** `src/routes/(site)/_store/account/` (file list) |
| Shop texts | `account` block in pt, en, es (screens, forms, states, security events). No `favorite` keys. Support link text exists in other blocks but is not used in account screens | **[code]** `src/lib/site/shop/shop-texts.ts` (grep) |
| Guest identity | Buyer identified by e-mail; no `user_id`, no link to `auth.users` | **[code]** `shop_checkouts.customer_email`, `customers.email_norm` (analysis §1) |
| Order status for buyers | `shop_tracking_view(order_id)` returns number, status, dates, currency, ETA, charges, total, lines (name, quantity, line total). No e-mail, address, cost or notes | **[code]** `supabase/migrations/20270108000100_shop_tracking.sql:101-129` |
| Guest tracking | Code sent by e-mail; migration `20270111000100` redefines `shop_tracking_request` to enqueue the code | **[code]** migration grep; delivery end-to-end **[confirmar]** |
| Delivery address | Snapshot per checkout (`ship_to` jsonb); no saved addresses table | **[code]** `20270105000100_shop_checkout.sql:151-180` |
| Invoices | Registry of invoices issued outside the ERP (number, series, PDF attached to the order); customer does not see it | **[code]** `20270112000100_shop_invoices.sql` header |
| Returns | Staff-only returns and refunds through the gateway; customer opening is an owner decision; no withdrawal-window data per country | **[code]** `20270128000100_returns.sql` header |
| Custom orders | Portal `/o/$token` with password; roadmap A6 flags it as friction | **[code]** `20261012001300_order_portal_password.sql`; **[code]** `docs/espacos/ecommerce-roadmap.md` A6 |
| Reviews, favorites, wishlist, reorder, coupons | None | **[code]** no table or route found |
| Back-in-stock | Waitlist exists only for closed countries, not for out-of-stock prints | **[code]** `20270109000100_shop_waitlist_funnel.sql` |
| Newsletter | Design only, not implemented | **[code]** `docs/espacos/newsletter.md` (status line) |
| Analytics | No consent banner, no client events | **[code]** `docs/espacos/storefront-analytics.md` §2 |
| Business rules | D8: guest, no account in MVP; revisit if international repeat purchase needs it. D9: tracking access options. D16: customer cancel until sent to Gelato. D24: no coupons or promotions | **[code]** `docs/espacos/ecommerce-roadmap.md` (decision table) |
| Tone | Evoke, connect, invite. Avoid "compre", "promoção", "exclusivo". WhatsApp only as "Fale connosco" | **[code]** `docs/design/ecommerce-homepage.md` tone line |
| Markets | Store is closed in production until markets open | **[code]** `docs/espacos/storefront-analytics.md` §8 note |

### 1.2 Gaps

| Gap | Why it matters |
|---|---|
| Closed by the account (orders list and detail); guests without an account still need a new code | Repeat purchase friction **[hypothesis]** |
| No reorder, no favorites | Common in e-commerce **[hypothesis]** |
| No saved address | Retyping on every order **[hypothesis]** |
| Self-service erasure built (UI); no export and no documented request path yet | RGPD/LGPD exposure; `docs/modulos/clientes.md` §111 says erasure procedure is not defined **[code]** |
| No customer-facing invoice or receipt | Buyers may ask for a document; tax rules are an accountant decision **[owner]** |

### 1.3 Baseline of typical account features [hypothesis]

No user research or competitor study is in the repository. The list below is a general e-commerce baseline, to be validated with real buyers before large investment:

Order history and tracking; reorder; invoices or receipts; saved addresses; favorites or wishlist; profile and preferences (language, marketing); returns; reviews; loyalty and discounts; data export and deletion; support contact.

## 2. Feature catalog

Effort: S, M, L (relative, for this team). Risk: where the feature can cause harm if wrong. Priority: **MVP** (first account release), **Next** (after MVP and real use), **Later** (no date), **Out** (not planned).

| ID | Feature | Value | Effort | Risk | Priority | Story |
|---|---|---|---|---|---|---|
| F1 | Sign in and sign out | Enables every account feature | M (per architecture) | High: identity and session | MVP (UI built) | CAP-1 |
| F2 | Order history list | Repeat buyers and support find orders without a code | S-M | Medium: buyer data, wrong-owner access | MVP (UI built) | CAP-2 |
| F3 | Order detail with status and tracking | Same view as `/track`; ends code flow for signed-in buyers | S (reuse view) | Medium | MVP (UI built) | CAP-3 |
| F4 | Support contact (WhatsApp, support only) | Help without a sales channel | S | Low: personal data in chat | MVP (built, mailto) | CAP-4 |
| F5 | Language preference | Used for account screens and e-mails | S | Low | MVP (UI built, settings language form) | CAP-5 |
| F6 | Data access and erasure request (documented path) | Legal need; trust | S (procedure) | High: personal data | MVP (built: request block, erase, export; request logging deferred) | CAP-6 |
| F7 | Reorder | Fast repeat purchase | S-M | Medium: cart lines, price and availability | Next (built, review clear, browser check pending) | CAP-7 |
| F8 | Favorites | Save prints for later | M | Low-medium | Next (built, account-only) | CAP-8 |
| F9 | Wishlist to bag | Bring favorites back to the bag | S (after F8) | Low: server validates cart | Next (built) | CAP-9 |
| F10 | Saved addresses | Faster checkout for repeat buyers | M | High: personal data; order copy must stay immutable | Next (built; no checkout prefill, see P9) | CAP-10 |
| F11 | Marketing consent in account | Newsletter preference | S-M (after newsletter) | High: consent law | Next (built) | CAP-11 |
| F12 | Invoices and receipts | Buyers and tax needs | M | High: tax and certified invoicing | Next (gated by accountant) | CAP-12 |
| F13 | Custom-order follow-up (art approval, status) | Custom buyers need one place | M | Medium: approval integrity | Next (list built, link-only; approval stays in `/o/$token`) | CAP-13 |
| F14 | Customer cancellation before sent to Gelato | Buyer control (D16) | M | High: refund | Next (after Gelato send exists) | CAP-14 |
| F15 | Self-service erasure | Right to erasure without e-mail | M | High | Built: server and UI (`settings.delete`) | CAP-15 |
| F16 | Self-service data export | Right of access | S-M | Medium | Next (built) | CAP-16 |
| F17 | Customer-opened returns and refund requests | Buyer rights for prints | L | High: refund, legal windows | Later (staff-side first; D14, D35) | none |
| F18 | Reviews | Social proof | L | Medium: moderation; no invented claims | Later (needs verified purchase) | none |
| F19 | Discounts and loyalty | Retention | L | Medium: out of roadmap (D24) | Out | none |
| F20 | Currency choice in account | Multi-currency | M | Medium | Out until D29 decides | none |
| F21 | Back-in-stock alerts | Demand signal for out-of-stock items | M | Medium: consent | Out (revisit with own-stock offers, D17) | none |
| F22 | Device and session management | Security | S | Low | Built: server and UI (`settings.sessions`) | none |
| F23 | Profile fields (name, phone) | Greeting by name, checkout prefill, delivery contact | S | Medium | Built: Settings "Perfil" card, greeting, checkout save (`customer-profile.md`) | with CAP-10 |

Notes:
- Print-on-demand items (Gelato) are never out of stock, so F21 has weak value **[hypothesis]**. Own-stock fair prints (D17) would be the case for it.
- F3 and F2 must reuse `shop_tracking_view` (one view function, not a fork).

## 3. User stories and acceptance criteria

### 3.1 Rules that apply to every story

- **Server snapshot only.** Every amount, status and line comes from the server (order snapshot, `order_totals`, `shop_tracking_view`). The browser never sends a price, total or status.
- **No internal fields.** Never show: costs, margin, supplier or Gelato identifiers, internal notes, exceptions, action log, team names, stock, payment internals, other customers' data, e-mail of another buyer.
- **Owner check, not existence check.** Another buyer's order and a non-existent order answer the same way (`not_found`).
- **Guest path unchanged.** Guest checkout, `/track` with code and `/o/$token` keep working without an account. No story changes checkout inputs or server recalculation.
- **Verified e-mail.** An account sees orders only for its verified e-mail. An unverified address shows nothing.
- **Copy.** pt-PT store register (memory and store direction), no "compre", "promoção", "exclusivo". Final language is [owner] decision 6.
- **Team separation.** Customer identity never appears in the team approval queue or pending counter (architecture CA-6).

### 3.2 MVP

**CAP-1 Sign in and sign out (F1)**
- As a buyer, I sign in and sign out, so my orders are private.
- Given an unknown e-mail, the sign-in answer is identical to a known one.
- Given a wrong or expired credential, the answer is one generic message; limits apply per e-mail and per IP.
- Sign-out ends the server session; a reload of any account page redirects to sign-in.
- Account pages are `noindex` and excluded from the sitemap.
- Auth method: decided by the architecture (e-mail code, password, Google).

**CAP-2 Order history (F2)**
- As a buyer, I see my orders, newest first, so I find one quickly.
- Each row shows: order number, date, status label, total (server snapshot), item count and currency.
- Only orders whose checkout e-mail matches my verified e-mail are listed.
- Empty state: "Ainda não há encomendas" with a link to the collection.
- Paging with a limit (for example 10 per page); no total count leak of other buyers.

**CAP-3 Order detail (F3)**
- As a buyer, I open one order and see its status, timeline and tracking, so I know when it arrives.
- The detail uses `shop_tracking_view`; wording and fields match `/track`.
- Shows lines (name, quantity, line total), charges and total from the snapshot, ETA when present.
- Shows no address (or only a masked city, owner decision), no e-mail, no internal fields.
- Cancelled quantities are shown as in `/track` (quantity minus cancelled).

**CAP-4 Support contact (F4)**
- As a buyer, I reach support on WhatsApp, so I get help without a sales channel.
- Link label "Fale connosco"; no purchase wording; WhatsApp is never the buy button.
- Message prefill, if any, contains at most the order number (owner decision 12).

**CAP-5 Language preference (F5)**
- As a buyer, I choose my language, so account screens and e-mails match it.
- Accepts only the store's active locales; stored once; applies to account screens and account e-mails.
- Currency is not changed here (F20 out).

**CAP-6 Data access and erasure request, documented path (F6)**
- As a buyer, I can ask for a copy or deletion of my data, so my RGPD/LGPD rights are respected.
- The account page and privacy text show one request path (e-mail or WhatsApp support; owner decision 8).
- The request is logged with date and type, without the request body in logs.
- The team answers within the deadline the owner and lawyer set. No deletion is done without identity check (the requester proves control of the e-mail, as in CAP-1).
- Retention of orders and payment records follows the accountant rule (owner decision 5); the request must say what is kept and why.

### 3.3 Next

**CAP-7 Reorder (F7)**
- As a buyer, I add the items of a past order to my bag again.
- Only current, active variants are added; the price is the current server price, never the old one.
- Unavailable or inactive items are listed as not added, with reason.
- Custom orders are not reorderable (CAP-13 handles them).
- Uses the existing server cart function; applies cart limits (max lines, max quantity) and market rules.
- Review: `code-reviewer` and `ecommerce-integrations` (touches cart creation, checkout-adjacent).

**CAP-8 Favorites (F8)**
- As a buyer, I save prints to revisit them.
- Add and remove from product card and product page; list in account.
- Stores only product (and variant) identifiers; the list shows current server price and availability.
- Inactive products disappear from the list with a neutral message, not an error.
- Guest favorites on the device only: owner decision 4.

**CAP-9 Wishlist to bag (F9)**
- As a buyer, I move a favorite to my bag.
- Each item goes through the existing server add-to-bag validation; the browser sends only variant id and quantity.
- Partial failure (limit reached, unavailable) reports which items failed and keeps the others.

**CAP-10 Saved addresses (F10)**
- As a buyer, I keep up to N addresses (owner decision 5) and pick one at checkout.
- Stored address is validated with the same server rules as `ship_to` (`checkout_ship_to_invalid`).
- The checkout copies the address into the order (immutable); later edits never change past orders.
- Checkout prefill from an account is a separate critical-zone change: `ecommerce-integrations` and `financial-auditor` review, and `security-analyst` for personal data.
- Erasure removes saved addresses (CAP-15).

**CAP-11 Marketing consent in account (F11)**
- As a buyer, I see and change my newsletter preference, so I control marketing.
- Shown only after the newsletter's double opt-in exists (`docs/espacos/newsletter.md`).
- Separate checkbox, unchecked by default, never bundled with the account or checkout consent.
- Withdrawal takes effect at once and is recorded with date and consent version.
- Every marketing e-mail keeps its own one-click unsubscribe.

**CAP-12 Invoices and receipts (F12)**
- As a buyer, I download the invoice document the team registered for my order.
- Shows only active invoices from the registry (`shop_invoices` not voided); credit notes are shown as credit notes.
- Document is served by a short-lived signed link after a sign-in check; no internal attachments.
- No tax rule is shown or computed here; the wording comes from the accountant.
- Blocked until the accountant confirms which document the buyer receives (owner decision 6 in §6 below, F12 gate).

**CAP-13 Custom-order follow-up (F13)**
- As a buyer, I see my custom orders with status and the art approval step.
- Shows the same status as `/o/$token`; approval uses the same server gate (approval recorded, version match).
- Changing the art after approval invalidates approval (existing rule); the account shows the new version as pending approval.
- Link to `/o/$token` stays available for buyers without an account.
- Review: `ecommerce-integrations` (art approval gates production).

**CAP-14 Customer cancellation before sent to Gelato (F14)**
- As a buyer, I cancel an order that has not been sent to production (D16).
- Available only while the order is not sent to Gelato; the button disappears after that with a neutral message.
- Cancel and refund are one server action; refund goes through the gateway flow only; payment rows stay immutable.
- Review: `financial-auditor`, `ecommerce-integrations`, `data-integrity-auditor`.
- Not built until the Gelato send exists (Phase 4).

**CAP-15 Self-service erasure (F15)**
- As a buyer, I delete my account and personal data from the account page.
- Step-up: a fresh code to my e-mail before the action.
- Removes account, sessions, saved addresses, favorites, marketing consent rows; keeps orders and payment records as the accountant rule says.
- Confirmation shows what was kept and why.
- Review: `security-analyst`, `data-integrity-auditor`.

**CAP-16 Self-service data export (F16)**
- As a buyer, I download my account data and order summaries (JSON or CSV).
- Exports only my data; no internal fields; file expires; link is signed and single-use.
- Format and scope: owner decision 9.

## 4. Dependencies and critical zones

### 4.1 Dependencies

| Dependency | Impact on this area |
|---|---|
| Auth design (`customer-account-architecture.md`) | Decided: separate customer identity, opaque session, e-mail code + password + Google, step-up. Superseded the earlier assumption of one credential. |
| Password | Built (reset by code, lockout, step-up); reviewed in slice 2 reports. |
| Google | Built (PKCE; link by `sub`; existing e-mail needs a mailbox code). Consent wording is an owner item. |
| Tracking e-mail delivered end to end | Guest path must work before accounts (analysis §4). **[confirmar]** |
| Shop open in one market | Without orders there is nothing to show (D8; markets closed). |
| Newsletter double opt-in | Needed for CAP-11. |
| Gelato send and gateway refund | Needed for CAP-14. |
| Accountant and lawyer | Needed for CAP-6 retention text, CAP-12, CAP-14 and the returns rule (F17). |
| Terms and privacy text (`shop_terms_public`) | Needed before accounts open. |
| CMS before public site (CLAUDE.md §1) | Account screens are code-owned copy first. |

### 4.2 Critical zones (CLAUDE.md §4)

| Zone | Stories | Reviewers |
|---|---|---|
| Customer data | CAP-1, CAP-2, CAP-6, CAP-10, CAP-15, CAP-16 | `security-analyst`; `data-integrity-auditor` for order linkage and erasure |
| Checkout and price | CAP-7, CAP-9, CAP-10 (prefill, if any) | `ecommerce-integrations`, `financial-auditor` for any checkout change |
| Refund | CAP-14 | `financial-auditor` |
| Invoices (tax) | CAP-12 | `business-analyst` + accountant; no rule invented |
| Art approval (custom) | CAP-13 | `ecommerce-integrations` |

Guest checkout, `/track` and `/o/$token` are not changed by any story. Diff check: no file under checkout, payment or cart write path changes for CAP-1..CAP-6.

## 5. Analytics (consent-aware)

Source: `docs/espacos/storefront-analytics.md`. No client event fires before consent where the law requires it (rule A7, D21).

| Event | Source | Properties | Phase |
|---|---|---|---|
| `account_sign_in_outcome` | Server | outcome only (`sent`, `ok`, `invalid`); no e-mail | Next, with aggregate reporting |
| `order_list_viewed` | none | Not tracked in MVP | Out |
| `reorder_added` | Server (CAP-7) | count of lines added; no account id | Next |
| `favorite_toggled` | Client, after consent | product id, action (add or remove) | Next, after consent banner (D21) |
| `marketing_consent_changed` | Server (CAP-11) | action only; stored in consent record, not analytics | Next |

Rules:
- Account id and e-mail are never in events, cookies or URLs.
- Money facts for reporting come from orders and webhooks, not from account pages.
- Account events are not funnel steps; they feed the SEO and product views only as counts.

## 6. Open decisions for the owner

Each item lists the recommendation. None is decided.

1. **When accounts open.** Recommend: after the first market is open and guest tracking e-mail works in production; not before. Guest-only stays the default (D8).
2. **Login methods.** SUPERSEDED: owner chose e-mail code + password + Google (architecture section 1). The e-mail-code-first recommendation no longer applies.
3. **Which orders show.** Recommend: site orders in MVP. ERP-created and custom orders via CAP-13 in Next (link-based until then).
4. **Guest favorites.** Recommend: account-only in Next. If guests need favorites earlier, device-only storage (no personal data) is acceptable.
5. **Saved addresses.** Recommend: up to 5 per account; no checkout prefill until a separate critical-zone review (CAP-10).
6. **Invoices and receipts.** Recommend: none shown to buyers until the accountant confirms which document is issued to the buyer and which one is registered (F12 gate). Do not show internal attachments.
7. **Customer cancellation and returns.** Recommend: cancellation (CAP-14) in Next after Gelato send; customer-opened returns (F17) later, after the jurist confirms country rules (D14, D35). Until then, a returns request goes through support.
8. **Data request path.** Recommend: one documented path in MVP (e-mail or WhatsApp support, with identity check), self-service erasure (CAP-15) next. Owner decides who answers and the deadline.
9. **Data export.** Recommend: Next (CAP-16), JSON plus CSV of account and order summaries. Owner decides scope.
10. **Account language.** Recommend: pt-PT for store copy, following the store direction and memory. Confirm the en and es variants (`shop-content-i18n.md` §6, item 7). Account copy stays code-owned until the CMS decision.
11. **Marketing consent in account.** Recommend: show it only after newsletter double opt-in (CAP-11). Never pre-selected.
12. **WhatsApp support prefill.** Recommend: no personal data in the prefill; order number at most.
13. **Back-in-stock alerts (F21).** Recommend: out, until own-stock offers (D17) show real stock-outs.
14. **Reviews (F18).** Recommend: later, only from verified purchases, with moderation and no invented claims.
15. **Discounts and loyalty (F19).** Recommend: out, consistent with D24.
16. **Currency in account (F20).** Recommend: out until D29 decides multi-currency.
17. **Custom-order approval inside account (CAP-13) vs link.** Recommend: link (`/o/$token`) until D9 is decided; then show in account with the same server gate.
18. **Profile fields (name, phone).** Decided: optional name and main phone, never asked at sign-up. Captured in Settings or at the first checkout through a "save to my account" box (checked only while the profile has no name). Greeting uses the first name only.

## 7. Validation of this document

- Doc only. No code, test, migration or data was changed or run.
- Evidence checked by reading the listed files and targeted searches. No runtime check, no database query.
- **[confirmar]** the tracking e-mail is delivered end to end. Auth parts were reconciled with the final architecture in PR10 (doc only).
- 2026-12-03: status of F1-F3, F5, F15, F22 and the evidence rows updated from the route and component file lists and `shop-texts.ts` only; behavior of the screens was not run.
