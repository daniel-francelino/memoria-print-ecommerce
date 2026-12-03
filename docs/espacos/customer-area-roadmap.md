# Customer area: delivery roadmap

Status: plan, 2026-12-03. Backlog and CAP/F ids: `customer-area-product.md`. Auth design: `customer-account-architecture.md`. Patterns: `customer-account-ui-plan.md`. Nothing here is implemented. Labels: **[code]** verified in files; **[owner]** owner decision; **[confirmar]** unverified.

## 1. Current state (verified in code)

| Item | State | Evidence |
|---|---|---|
| Sign-in/up (code, password, Google), forgot/reset, link Google | Built | `src/routes/(site)/_store/account/{sign-in*,sign-up,forgot-password,link}.tsx`, `_auth/reset-password.tsx` |
| Orders list, order detail (reuses `TrackingOrderView`) | Built | `_auth/index.tsx`, `_auth/orders.$number.tsx`, `components/site/shop/account/{orders-list,order-detail}.tsx` |
| Settings: language, e-mail change, sessions, erase | Built | `_auth/settings.{index,email,sessions,delete}.tsx` |
| Header entry | Built: user icon links to `/account` or sign-in by session | `shop-header-links.tsx:80` |
| Account nav | Orders and Settings only; no favorites, addresses, support link | `account-nav.tsx`, `settings-more-links.tsx` (email, sessions, erase) |
| CAP-4 support link | Missing in account (text `support` exists in other blocks) | `shop-texts.ts:317,772`; no use in `components/site/shop/account/` |
| CAP-6 data request path | Missing (only erase UI) | no key or screen |
| CAP-16 export | Missing | no function in `lib/site/shop/account/` |
| Claim CTA (S16) | Missing | no `claim-account-cta`; `thanks.tsx`, `track.tsx` have no account link |
| Account order detail vs `/track` | Same component `TrackingOrderView`; no link between the two surfaces | `order-detail.tsx:8`; `/track` has no account link |
| F7-F14 | No table, route, function or text | no `favorite`, `address`, `invoice` account code; migrations end at `20270202000900_*` |
| Cart | Server cart by cookie token; add needs `marketId`, `variantId`, `quantity` | `cart.functions.ts:151`, `shop_cart_add` (`20270104000100_shop_cart.sql:113`) |
| Tracking view fields | No variant ids, no address | `shop_tracking_view` (`20270108000100_shop_tracking.sql`) |
| Gelato send, e-mail sender | Not enabled: checklist all open, `email.send` fails closed | `ecommerce-gate-lancamento.md` (lines 34, 63, 91) |

Tests exist for account logic (vitest, `lib/site/shop/account/*.test.ts`); no UI or SQL tests were run for this doc.

## 2. Phases

Order: MVP gaps, then no-blocker features by value, then gated features. Each phase is shippable alone. Every new Postgres object follows the account pattern: RLS on, no grants, `security definer` for `service_role`, token-hash resolves the account in SQL, new migration file, then `db:types` and `check:consistency`.

| Phase | Scope | Effort | Depends on |
|---|---|---|---|
| P0 | CAP-4, CAP-6, S16 claim CTA, `/track` to account link, nav slots | S | owner 8, 12 |
| P1 | F8 favorites (account), CAP-9 wishlist to bag | M | none |
| P2 | CAP-7 reorder | M | P1 helper optional |
| P3 | CAP-16 export | S-M | owner 9 |
| P4 | F10/F23 saved addresses (no checkout prefill) | M | owner 5 |
| P5 | F13 custom-order follow-up | M | owner 17 / D9 |
| P6 | F11 marketing consent | S-M | newsletter built |
| P7 | F12 invoices | M | accountant |
| P8 | F14 customer cancellation | M-L | Gelato send live, refund flow |
| P9 | Checkout prefill from saved address | M | P4 + critical review |
| Later/Out | F17, F18; F19, F20, F21 | - | jurist, D14/D35; D24, D29, D17 |

### P0 MVP gaps (top priority)

| Field | Content |
|---|---|
| Scope | CAP-4 "Fale connosco" link in account (settings and orders empty/detail), message prefill at most the order number; CAP-6 one documented request path (data copy or deletion by support) with request logged (date, type, no body) and a privacy text line; S16 claim CTA on `/thanks` and in guest tracking view (links to sign-in, no prefill unless thanks already has the e-mail [confirmar]); on order detail a note that the code flow still works; account nav slots prepared |
| Why first | Closes the MVP definition; texts and links only, no money or schema risk; claim CTA is the only way guest buyers discover the account |
| Blockers | Owner 8 (who answers, deadline), owner 12 (prefill), support WhatsApp number from CMS contacts [confirmar source]. Tracking e-mail delivery must work first (gate item L39) |
| Data | CAP-6 log: one small table `customer_data_requests` (account id, kind, created_at) or reuse `customer_security_events` kind list (new migration extends check). Recommend reuse, no new table |
| Files | `account-nav.tsx`, `settings-more-links.tsx`, new `claim-account-cta.tsx`, `thanks.tsx`, `tracking-order-view.tsx` host (track page only, view unchanged for account), `shop-texts.ts` (pt, en, es), one migration if events reused |
| Critical zone | Customer data (CAP-6). Reviewer: `security-analyst`. Claim CTA touches thanks and track pages but not checkout or `/track` logic; diff check: no change under checkout, payment, cart write |
| Accept | Link visible signed-in; request path creates a logged request without body; guest `/track`, `/o/$token`, checkout behave identically; texts in 3 languages; typecheck, lint, check:consistency pass |

### P1 Favorites and wishlist to bag

| Field | Content |
|---|---|
| Scope | F8, CAP-8, CAP-9: heart on product card and page, `/account/favorites`; list shows current server price and availability; inactive items vanish neutrally; "add to bag" per item and "add all" with per-item result |
| Why | Highest value, no money change, no external blocker |
| Blockers | Owner 4 (guest favorites; recommend account-only first; device-only later needs no PII). Heart for signed-out users sends to sign-in |
| Data | Table `customer_favorites` (account id, product id, optional variant id, created_at, unique). FK cascade on account so erase removes it; erase function must be checked to cover it |
| Files | new migration; `lib/site/shop/account/account-favorites*.ts`; product card/page components; account route and nav; `ServiceRpc` entries; texts |
| Critical zone | CAP-9 adds to bag: checkout/price. Reviewers: `code-reviewer`, `ecommerce-integrations`. Browser sends only variant id and quantity; reuse `addToCart` server path, no new price logic |
| Accept | Foreign account cannot read or write others' rows; erase removes rows; add to bag recalculated by server; partial failures reported; list read is no-store |
| Note | Product cards are public and cacheable: do not bake favorite state into cached catalog reads; fetch favorite ids in a separate account query |

### P2 Reorder

| Field | Content |
|---|---|
| Scope | CAP-7: "Pedir de novo" on order detail and row |
| Why | Strong repeat-purchase value; reuses cart |
| Blockers | Needs variant ids per order line, which `shop_tracking_view` does not return. Add an account-scoped SQL function (owner check by e-mail, same as order detail) returning variant ids; do not fork or widen the tracking view |
| Data | New function only, no table |
| Files | migration; `account-orders.functions.ts`; order detail button; server action that loops existing `shop_cart_add` rules (market, limits) |
| Critical zone | Checkout/price. Reviewers: `ecommerce-integrations`, `code-reviewer`, `financial-auditor` if any price/market logic is touched |
| Accept | Current price only; inactive/unavailable lines listed as not added with reason; custom orders excluded; cart limits and market rules enforced server-side; foreign order = `not_found`; market closed handled |
| Note | Reorder needs a market: use the cart's market or the original order's if open, never a client-sent price |

### P3 Data export

| Field | Content |
|---|---|
| Scope | CAP-16: JSON (plus CSV if owner wants) of account, preferences, order summaries, favorites/addresses once they exist |
| Why | Completes RGPD access right with erase already built |
| Blockers | Owner 9 (scope/format). Build after P1 and P4 so one export covers all rows, or make the exporter section-based |
| Data | Single-use signed download or direct response with step-up; no storage if generated on the fly (recommend: step-up, generated in the response, no file kept) |
| Critical zone | Customer data. `security-analyst`, `data-integrity-auditor` |
| Accept | Only own data; no internal fields; requires fresh step-up; rate limited; security event logged |

### P4 Saved addresses

| Field | Content |
|---|---|
| Scope | F10, F23 (only fields addresses need): list, add, edit, delete, up to 5; no checkout prefill |
| Blockers | Owner 5 (limit, prefill). Validation must reuse `ship_to` rules (`checkout_ship_to_invalid`) |
| Data | Table `customer_addresses` with `version` optimistic lock; cascade on account; erase covers it |
| Critical zone | Customer data. `security-analyst`, `data-integrity-auditor` |
| Accept | Same validation as checkout; no effect on existing orders; erase removes; max enforced in SQL |

### P5 Custom-order follow-up

| Field | Content |
|---|---|
| Scope | F13, CAP-13: list custom orders, status, approval step |
| Blockers | Owner 17 / D9. Recommend: phase 5a links to `/o/$token` only (S); 5b in-account approval later with the same server gate. Custom orders are ERP-created and not matched by e-mail today [code: architecture 2.2]; linkage rule needed |
| Critical zone | Art approval. `ecommerce-integrations` (approval gates production), `data-integrity-auditor` |
| Accept | Approval recorded with version match; art change invalidates approval; `/o/$token` unchanged |

### P6 Marketing consent

| Field | Content |
|---|---|
| Scope | F11, CAP-11 |
| Blockers | Newsletter (`newsletter.md`) is design only; needs its double opt-in tables first. Do not build a consent switch without it |
| Data | Reuse newsletter consent rows (date, consent version); account page reads and writes them |
| Critical zone | Consent law. `security-analyst`; owner/lawyer for wording |
| Accept | Unchecked by default; separate from account and checkout consent; withdrawal immediate and recorded |

### P7 Invoices

| Field | Content |
|---|---|
| Scope | F12, CAP-12: list active `shop_invoices` per own order, signed short-lived link, credit notes labelled |
| Blockers | Accountant must confirm which document the buyer receives (owner 6). ERP does not issue certified invoices. No tax text invented |
| Critical zone | Tax. `business-analyst` plus `financial-auditor`; `security-analyst` for signed links |
| Accept | Voided invoices hidden; no internal attachments; owner check; link expires |

### P8 Customer cancellation

| Field | Content |
|---|---|
| Scope | F14, CAP-14 |
| Blockers | Gelato send and webhooks live (gate checklist open), refund through gateway tested, owner 7 |
| Critical zone | Refund and Gelato send. `financial-auditor`, `ecommerce-integrations`, `data-integrity-auditor`. Test plan from `test-designer` before done |
| Accept | One server action (cancel plus refund); impossible after send; payments untouched; idempotent; button disappears with neutral text |

### P9 Checkout prefill (separate change)

Only after P4 and a dedicated review. Scope: select a saved address at checkout, server copies it into `ship_to` immutably. Reviewers: `ecommerce-integrations`, `financial-auditor`, `security-analyst`. Guest checkout stays the default and untouched. Effort M. Not part of P4.

## 3. Owner decisions before each phase

| Phase | Decision | Recommendation |
|---|---|---|
| P0 | 8 data-request path and deadline; 12 WhatsApp prefill | One support path with identity check; prefill with order number at most |
| P0 | Confirm tracking e-mail delivered in production | Required before promoting accounts |
| P1 | 4 guest favorites | Account-only now; device-only later if asked |
| P2 | Reorder when original market is closed | Block with neutral message |
| P3 | 9 export scope | JSON of account and order summaries, step-up, no stored file |
| P4 | 5 address limit; prefill | 5; prefill deferred to P9 |
| P5 | 17 / D9 | Link only first |
| P6 | 11 and newsletter go-ahead | After double opt-in exists |
| P7 | 6 accountant document | Hide until confirmed |
| P8 | 7 cancellation window | After Gelato send live |
| All | 1 when accounts open; 10 en/es copy | After first market open |

## 4. Architectural risks and reuse

| Topic | Note |
|---|---|
| Orders linked by e-mail | Every new feature that lists orders must go through the same e-mail-owner SQL check as `CustomerOrdersList`. After an e-mail change old orders drop from the list (known, in architecture 2.2); reorder, invoices and export inherit this |
| Reuse `shop_tracking_view` | Keep one view for detail. Reorder and invoices get their own account-scoped functions instead of extending it, because it is also public via `/track` |
| Reuse cart | `addToCart` path (`shop_cart_add`, cookie token, market) for P1 and P2; never a new write path. The cart cookie and the account session stay independent |
| Guest favorites | Device-only is possible with no PII but needs consent review (storage) and merge on sign-in; defer |
| Public caching | Catalog reads are cached (`readCached`); personal state (favorite flag) must come from a separate no-store call |
| Erasure coverage | Each new table (favorites, addresses, requests, consent) needs cascade and a test that `eraseAccount` removes it; retention of orders unchanged |
| Rate limits and step-up | New writes use `allowed()` and the existing step-up for sensitive ones (export, address delete is not sensitive) |
| Texts | Every string in `shop-texts.ts` pt/en/es; pt-PT register; no "compre", "promoção" |
| Unchanged | Guest checkout, `/track`, `/o/$token`; no phase edits them except P0 adding a CTA beside (not inside) their logic |
| Tests | No SQL tests exist; money-adjacent phases (P2, P8) need `test-designer` plans before done |
