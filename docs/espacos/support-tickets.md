# Support tickets (P10): design

Status: built 2026-12-03 (code uncommitted, migrations not applied, no browser pass). Originally design only. Owner wants: the customer opens a ticket in the store, the team manages and answers it in the private admin. Labels: **[code]** verified in files; **[owner]** owner decision; **[confirmar]** unverified. Related: `customer-area-roadmap.md` (section 6 decision "Support tickets"), `customer-area-product.md` (CAP-4, CAP-6), `customer-account-architecture.md`, `email-delivery.md`, `newsletter.md`.

Language: public store pt-PT (en, es); backoffice pt-BR; e-mail templates pt-PT / pt-BR / en (es falls back to en) [code: `email-delivery.md` 1].

## 1. Evidence (verified in code)

| Fact | Where |
|---|---|
| Support today is `mailto:hello@memoriaprint.pt` with a subject; no ticket, no log | `lib/shared/contact.ts`, `components/site/shop/support-link.tsx`, `settings-more-links.tsx` |
| Customer side: cookie session, token hash resolved in SQL (`customer_session_account(p_token_hash)`), tables RLS on, no grants, functions for `service_role` only | `customer-account-architecture.md` 2.1; migration `20270202000500` |
| Sign-in by e-mail code creates the account on first verified code; `returnTo` allowlist `/account/**` | architecture 2.1, 4 |
| Admin side pattern: `requireActionServer(Action.X)` then RPC; SQL guarded by `has_action(...)`, granted to `authenticated`; new actions inserted with default-off flag, not given to roles | `newsletter-admin.functions.ts`, migration `20270202001600` |
| Inbox model: `site.requests` list, counts, status, internal note, sidebar badge `newRequests` | `lib/cms/requests/requests.functions.ts`, `nav-config.ts:281`, `routes/admin/_app.tsx:53` |
| E-mail: SQL enqueue `shop_email_enqueue(dedupe, payload)` (internal, swallows errors), payload scrubbed after send; templates in `email/templates.ts`; `EmailMessage` has only `to, subject, text`, no `replyTo`; sender not enabled yet | `email/types.ts`, `email-delivery.md`, gate checklist |
| Rate limiter `allowed()` fails closed; keys are hashed IP and HMACs | `lib/site/shop/rate-limit.ts`, architecture 3.7 |
| Erase deletes account rows, keeps orders; new tables must be covered | architecture 7; roadmap risk table |
| Customers (`customers` fiche) are a commercial contact, not users | `docs/modulos/clientes.md` |

## 2. Decisions and recommendations

### 2.1 Who can open a ticket

| Option | Verdict |
|---|---|
| Signed-in account only | **Recommended v1.** A signed-out visitor taps "Fale connosco", lands on sign-in (e-mail code, account is created on first verified code), returns to the form (`returnTo=/account/support/new`). This already is "guest with e-mail verification": no second verification mechanism, no second access model |
| Guest with own code and per-ticket link token (like `/o/$token`) | Rejected for v1: a second identity path (token table, link in e-mail, rate limits, enumeration surface) for little gain. Revisit only if sign-in friction shows up in data |
| mailto | Stays as fallback (7) |

Order link: optional `order_number`, validated in SQL with the same e-mail-owner check as `customer_order_get`; stored as text copy (no FK). Foreign or unknown number: ticket creation fails with the same neutral error as not found. The order form entry point is the account order detail ("Preciso de ajuda com esta encomenda", prefilled).

### 2.2 Ticket model

| Item | Decision |
|---|---|
| Category | `order`, `data_request`, `other` (check constraint, extend by migration). `data_request` has `request_kind`: `access`, `erasure`, `rectification`, `other` |
| Subject | Single line, 3..120 chars, plain text |
| Thread | Messages from customer and staff, body 1..4000 chars, plain text. Customer cap 50 messages per ticket |
| Status | `open` (staff turn), `answered` (staff replied, customer turn), `waiting_customer` (staff needs info; used for "paused" reporting), `closed`. Customer message sets `open`; staff reply sets `answered`, or `waiting_customer` if staff ticks "needs information"; staff or customer can close. Customer reply to a closed ticket reopens it within 30 days **[owner]**, later: new ticket |
| Attachments | **None in v1.** Reason: storage, MIME sniffing, malware and PII scope. v2 option: up to 3 images (jpeg/png/webp, 5 MB each) in a private R2 prefix, server-side signature check, signed short-lived URL, deleted with the ticket redaction. Needs its own review |
| Priority | None in v1. `data_request` is highlighted by category and sorted first within `open` |
| Assignee | Nullable `assignee_id`; "assign to me" / unassign only; assignee must hold `support.reply` |
| Internal notes | Separate table, never returned by any customer function |
| Audit | Small events table (created, status change, assign, note added): actor and time, no body |
| CAP-6 | A `data_request` ticket is the log: created_at (date), `request_kind` (type), account link; identity = verified e-mail code session. No body is written to application logs, only id and kind. Erasure and export keep the self-service paths (`eraseAccount`, `customerDataExport`); the form says so and links them first. Ticket is the fallback and the proof of request. Reply deadline is **[owner]** with the lawyer |

### 2.3 Data model (new migrations, never edit old)

All tables: RLS on, no policy, `revoke all` from `public, anon, authenticated, service_role` (account pattern). Access only through `security definer` functions with `set search_path`.

| Table | Columns (key points) |
|---|---|
| `support_tickets` | `id uuid pk`, `number bigint identity unique` (shown to customer and staff), `account_id uuid null references customer_accounts on delete set null`, `category`, `request_kind null` (only for `data_request`), `order_number text null` (<= 40), `subject`, `status`, `locale` (copied from account, for e-mails), `assignee_id uuid null` (profiles, set null), `version int`, `created_at`, `updated_at`, `last_customer_at`, `last_staff_at`, `closed_at`, `redacted_at null` |
| `support_messages` | `id`, `ticket_id fk cascade`, `author_kind` in (`customer`, `staff`), `author_user_id null` (staff only), `body` (check 1..4000, no NUL), `created_at`, `redacted_at null` |
| `support_ticket_notes` | `id`, `ticket_id fk cascade`, `author_user_id`, `body` (1..2000), `created_at`. Separate table so no filter bug can leak a note to the customer |
| `support_ticket_events` | `id`, `ticket_id fk cascade`, `kind`, `actor_user_id null`, `created_at` |

Indexes: `(status, updated_at desc)`, `(account_id, created_at desc)`, `(ticket_id, created_at)`. Max 5 non-closed tickets per account, enforced in SQL.

Functions

| Side | Functions | Grant | Guard |
|---|---|---|---|
| Customer | `customer_support_create(p_token_hash, category, kind, order_number, subject, body)`, `customer_support_list(p_token_hash, cursor, limit)`, `customer_support_get(p_token_hash, p_number)` (thread, no notes, no assignee name), `customer_support_reply(p_token_hash, p_number, body)`, `customer_support_close(p_token_hash, p_number)` | `service_role` only | `customer_session_account(p_token_hash)`; ticket must belong to that account, else `not_found` |
| Admin | `support_admin_list(status, category, assignee, search, limit, offset)` (search by number, order number, subject), `support_admin_counts()`, `support_admin_get(number)` (thread, notes, events, customer e-mail, locale), `support_admin_reply(number, body, needs_info, version)`, `support_admin_note_add`, `support_admin_set_status(number, status, version)`, `support_admin_assign` | `authenticated` | `has_action('support.view')` for reads, `support.reply` for reply, note, assign; `support.close` for close and reopen |

Enqueue (inside the create and staff-reply functions, same transaction, via `shop_email_enqueue`, errors swallowed): `support_received:<ticket id>` and `support_reply:<message id>`. The payload carries recipient, locale, ticket number, template name; never subject or body.

Permissions (catalog in `actions.ts` plus the same migration insert style as `newsletter.view`; default-off; not assigned to any role by this work; the existing admin behaviour for new actions is unchanged, see `roles-and-actions.md`)

| Action | Key | Depends on | Meaning |
|---|---|---|---|
| `Action.Support.View` | `support.view` | none | See inbox, threads, notes, customer e-mail |
| `Action.Support.Reply` | `support.reply` | view | Reply, add notes, assign |
| `Action.Support.Close` | `support.close` | view | Close and reopen |

Also add `support: "Suporte"` to `moduleLabels`. A fourth key `support.privacy` (data requests only) is not recommended for v1 **[owner]**.

Retention and erasure

| Case | Recommendation |
|---|---|
| Account erased (`customer_account_erase`, replaced in a new migration) | `account_id` becomes null (FK set null); all message and note bodies are redacted (`body` replaced, `redacted_at` set); subject replaced by a neutral constant; ticket skeleton stays (number, category, kind, dates, status closed). No e-mail is stored on tickets, so nothing else to erase. A test must prove `eraseAccount` covers tickets |
| `data_request` skeleton | Kept as accountability proof (date, kind, no PII) **[owner + lawyer: period]** |
| Closed tickets | Redact bodies after N months, default proposal 24 months after close; purge function reuses the retention hook style (off until the owner sets the period) **[owner + accountant/lawyer]** |
| Order-related tickets | May be needed for disputes or refunds; accountant/lawyer rule on the minimum **[owner]** |

### 2.4 Customer surfaces (pt-PT, en, es in `shop-texts.ts`)

| Surface | Route | Notes |
|---|---|---|
| Entry points | "Fale connosco" in `support-link.tsx`, account nav item "Apoio", order detail button, data-request block in settings | Signed-out: sign-in then back. Settings data request opens form with category `data_request` and kind preset |
| New ticket | `/account/support/new` (`?order=`, `?category=`) | Category select, optional order select (own orders), subject, message, honeypot field, counters, neutral errors, success shows ticket number |
| My tickets | `/account/support` | Status chip, last activity, open first; cursor pagination; no-store |
| Thread | `/account/support/$number` | Messages in order, reply box (hidden when closed), "Fechar pedido", reopen by replying within window; staff messages labelled "Equipa Memoria Print" (no staff names) |
| Notification e-mails | `support_received`, `support_reply` | Fixed text, ticket number and link to `/account/support/<number>` only (no subject, no message body). Text: "do not reply to this e-mail, reply in your account" (no `replyTo`, no inbound mail in v1). Dedupe per ticket / message |

### 2.5 Admin surfaces (pt-BR)

| Surface | Decision |
|---|---|
| Location | **`/admin/site/support`**, next to "Pedidos de personalizado" and "Newsletter" in the Site nav group. Reasons: same inbox pattern and sidebar badge as `site.requests`; the customer-facing site space owns the feature (`lib/site/support`, no cross-space import); permissions module `support` is independent of ERP `customers`; ERP `customers` fiche is a commercial contact, not the account. Link from the ticket to the ERP customer is a later nicety (by e-mail match), not v1 |
| Inbox | List with filters (status, category, assignee "mine/unassigned", search number/order), counts per status, sorted `open` first, data requests flagged; pagination as newsletter |
| Thread | Customer e-mail and locale, order number link to the ERP order if it exists [confirmar link route], messages, reply box with "preciso de mais informações" toggle, status buttons, assign to me, **internal notes panel** (visibly distinct, "só equipa"), events list |
| Concurrency | `version` check on reply and status change; conflict message like other admin screens |
| Badge | `openTickets` = count of `status = 'open'`, new `NavBadge` entry; loaded in `routes/admin/_app.tsx` for users with `support.view`; also a line on the `/admin/site` overview |
| Nav | Entry guarded by `Action.Support.View` |

### 2.6 Abuse and privacy

| Threat | Control |
|---|---|
| Spam / flooding | `allowed()` limits (values **[owner]**, proposal): create 3/h and 10/day per account, 10/h per hashed IP; reply 20/h per account; 5 open tickets per account; 50 messages per ticket; honeypot field (silent success, nothing stored); optional Turnstile reuse only if abuse appears |
| Size and content | zod and SQL checks (subject 120, body 4000, notes 2000); strip NUL and control characters, normalize newlines; no HTML accepted |
| XSS | Subject and bodies rendered only as React text nodes with `white-space: pre-wrap`; no `dangerouslySetInnerHTML`, no auto-linking and no markdown in v1; same in admin |
| E-mail injection | No user text in subject, recipient or headers; e-mail body is a fixed template with a number and a fixed-origin link (`SITE_URL`) |
| Internal notes | Separate table, not selected by any customer function; staff-side get is the only reader |
| Enumeration and isolation | Customer functions resolve the account from the token hash in SQL and filter by it; foreign or unknown number is `not_found`, identical body and timing class; the app never passes an account id; sequential ticket numbers are acceptable because every read needs the owner |
| PII in logs | Logs and job payloads carry ids, kind and error codes only; never subject, body, e-mail; payload scrub already applies to the queue |
| Staff exposure | Staff see the customer e-mail only with `support.view`; no card data can exist (form warns not to send card or password) |
| CSRF / origin | `isSameOrigin()` on every customer POST, as account functions |
| Admin writes | SQL `has_action`; server fn `requireActionServer`; roles never granted automatically |

### 2.7 Existing links

| Link | Decision |
|---|---|
| `mailto:hello@memoriaprint.pt` | **Keep as fallback**, demoted: shown in the new-ticket page footer ("Prefere e-mail?") and when the e-mail sender is not configured, in privacy text and for signed-out users who do not want an account. Primary CTA becomes the ticket form. Mailbox constant stays |
| WhatsApp | Not wired (owner 12); no change. If wired later it is a link to the same support entry, not a second channel of record |
| Data-request block in settings | Replace mailto with the ticket form preset to `data_request`; keep self-service erase and export links above it |

## 3. Phases (slices of about 35 tool turns, max 3 developers in parallel)

Migration names: `20270202001700_support_tickets.sql` (S1), `20270202001800_support_admin.sql` (S3a). Shared files are touched by one slice only (column "Owns"). Contract frozen at the end of S1: table and function names above, `Action.Support.*`, template names `support_received` / `support_reply`, constants in `lib/site/support/support-types.ts`.

| Slice | Wave | Scope | Owns (exclusive) | Effort | Critical zone | Reviewers |
|---|---|---|---|---|---|---|
| S1 DB core | 1 | Tables, RLS lockdown, `support.*` catalog and SQL insert, customer functions, enqueue calls, erase update (new migration replacing function), `ServiceRpc` names, ALL `query-keys.ts` entries for customer and admin, `support-types.ts` (enums, limits, messages), `db:types`, `check:consistency` | `supabase/migrations/...001700*`, `lib/shared/auth/actions.ts`, `lib/shared/supabase/service.server.ts`, `lib/shared/query-keys.ts`, generated DB types, `lib/site/support/support-types.ts` | M-L | Customer data | `security-analyst`, `data-integrity-auditor` (SQL isolation, notes separation, erase coverage, order-owner check) |
| S2 Customer server and UI | 2 | Server fns (create, list, get, reply, close) with origin, IP hash, rate limits, honeypot; routes new/list/thread; entry points (support link, account nav, order detail button, settings data request); `shop-texts.ts` pt/en/es | `lib/site/support/support.functions.ts` and `support.ts`, `routes/(site)/_store/account/_auth/support*.tsx`, `components/site/shop/account/support/*`, `support-link.tsx`, `account-nav.tsx`, `settings-more-links.tsx`, `order-detail.tsx`, `shop-texts.ts` | L (split S2a server+form, S2b list+thread+entry points if over budget; S2b starts after S2a) | Customer data | `security-analyst` |
| S3a Admin SQL and server | 2 | Admin functions migration, server fns (list, counts, get, reply, note, status, assign) with `requireActionServer`, zod output parse | `supabase/migrations/...001800*`, `lib/site/support/support-admin*.ts` | M | Customer data | `security-analyst`, `data-integrity-auditor` (version lock, status machine) |
| S4 E-mails | 2 | Templates `support_received`, `support_reply` in pt-PT/pt-BR/en, enum entries, `email-send.ts` handling and tests (no subject/body in payload, scrub, dedupe) | `lib/shared/email/{types,templates,email-send}.ts` and their tests | S | none (no money) | `code-reviewer` |
| S3b Admin UI | 3 | Inbox route, thread route, reply/note/status/assign UI, sidebar badge and loader, nav entry, site overview line | `routes/admin/_app/(cms)/site/support*.tsx`, `components/cms/support/*`, `nav-config.ts`, `app-sidebar.tsx`, `routes/admin/_app.tsx`, `routes/admin/_app/(cms)/site/index.tsx` | M-L | none beyond S3a | `code-reviewer`, `ux-ui-designer` optional |
| S5 Tests | 3 | `test-designer` plan, then vitest for pure logic (limits, status machine helpers, honeypot, schemas); SQL scenarios listed for the DB-up run | `lib/site/support/*.test.ts` | S-M | n/a | `test-reviewer` |
| S6 Review and verification | 4 | Independent review of all, SQL isolation run with DB up, browser pass both spaces, docs update (`customer-area-roadmap.md` status, `clientes.md` pointer if needed, e-mail doc) | docs only | S-M | Customer data | `security-analyst`, `data-integrity-auditor`, `code-reviewer` |

Waves: 1 = S1 alone; 2 = S2, S3a, S4 in parallel (3 developers, disjoint files); 3 = S3b, S5 (and S2b if split); 4 = S6.

Acceptance (per slice)

| Slice | Accept |
|---|---|
| S1 | `anon` and `authenticated` cannot read or execute any customer object; `service_role` has no table grant; foreign account gets `not_found`; notes never in any customer function output; order number must belong to the e-mail; max 5 open tickets enforced; erase redacts bodies and nulls `account_id`; `check:consistency` passes |
| S2 | Signed-out visitor is routed to sign-in and back; ticket created with number shown; data request logged with kind and date, no body in logs; honeypot stores nothing; rate-limited; plain-text render verified with a `<script>` payload; texts in 3 languages; guest checkout, `/track`, `/o/$token` unchanged (diff check) |
| S3a | Every function fails without the matching `has_action`; reply with stale `version` conflicts; status transitions follow 2.2; customer e-mail only returned to `support.view` |
| S3b | Entry and badge hidden without `support.view`; reply, note, close buttons hidden without their action; notes visually distinct; badge equals count of `open`; pt-BR texts |
| S4 | Subject and body absent from payload and e-mail; fixed link origin; dedupe per message; renders pt-PT, pt-BR, en |
| S6 | No blockers open; validation actually run and listed (typecheck, lint, vitest, `check:consistency`, `format:check`); migrations not applied remotely without owner |

## 4. Open owner decisions

| # | Decision | Recommendation |
|---|---|---|
| T1 | Who may open | Signed-in account only; signed-out goes through e-mail code sign-in; no separate guest path |
| T2 | Attachments | None in v1; later up to 3 images in private storage |
| T3 | Support reply deadline and who answers (owner 8) | Staff with `support.reply`; data-request deadline set with the lawyer; show no promise in copy until set |
| T4 | Retention of closed tickets | Redact bodies 24 months after close; skeleton of `data_request` kept for proof; confirm with accountant and lawyer |
| T5 | Reopen window for customer reply | 30 days |
| T6 | Auto-close of `answered` tickets with no customer reply | After 14 days (needs a scheduled job; defer if the jobs tick is not reliable [confirmar]) |
| T7 | Who receives permissions | Grant manually per role after build; none by default |
| T8 | Separate permission for data requests (`support.privacy`) | Not in v1 |
| T9 | Staff e-mail alert on new ticket | Badge only in v1; e-mail alert later (the shared mailbox could receive it once the sender works) |
| T10 | Reply by e-mail (inbound) | Not in v1; needs provider inbound parsing and `replyTo` support |
| T11 | Mailto and WhatsApp | Keep mailto as fallback; WhatsApp stays unwired |
| T12 | Ticket categories list | order, data request, other; add "product question" only if the owner wants it |
| T13 | Dependency | E-mail sender must be live (gate checklist) before enabling tickets in production, or customers get no notification |

## Owner decisions recorded (2026-12-03)

| Item | Decision | Note |
|---|---|---|
| T1 who opens | Signed-in account only (sign-in by e-mail code first) | As recommended |
| T2 attachments | Up to 3 images already in v1 | Differs from recommendation: needs private storage, type/size/count validation, signed short-lived access, erase and review by `security-analyst` |
| T9 staff alert | Badge counter in admin only, no staff e-mail | As recommended |
| T4 retention | Keep closed tickets without a time limit | Differs from recommendation (24 months). Risk: RGPD minimisation; mitigation kept: account erasure still redacts bodies and nulls `account_id`; lawyer to confirm |


## Retention risk (RGPD)

Closed tickets (bodies, subject, notes, images) are kept without a time limit until the customer erases the account. This conflicts with RGPD art. 5(1)(e) storage limitation and art. 13 transparency. Owner decisions pending (security review `docs/auditorias/support-tickets-security-review.md`, F2); retention is unchanged:

1. State a retention period in the privacy notice (for example 24-36 months after close).
2. Shorter limit for attachments (for example 90 days after close), reusing the `support_attachment_purge` queue.
3. A later job that reuses the erasure redaction on closed tickets older than N, keeping the skeleton; `data_request` tickets may be kept longer as accountability evidence with bodies redacted.

Also in the unapplied migrations: at most 100 live attachments per account (`attachment_limit`), and hidden bidi/zero-width characters are rejected in subjects and original file names.

## Storage requirements

Support images live under `support/<uuid>.<ext>` and are served only by signed URLs (300 s). One strategy for customer and staff paths (`src/lib/site/shop/support/support-storage.server.ts`):

- `STORAGE_PROVIDER=r2` with `R2_BUCKET` (private) and the R2 credentials. `R2_BUCKET` must differ from `R2_PUBLIC_BUCKET`.
- Otherwise the private Supabase bucket `media` (`public=false`, forced by the media migration) through a service-role client (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`). Authorization is the server-side `has_action` / session check; staff do not need storage policies.
- Fail closed: if the configured provider is incomplete, uploads fail (customer `AttachmentUnavailable`, staff `unavailable`), URLs are not issued and nothing falls back to a public bucket or URL. With `STORAGE_PROVIDER=r2` and a missing R2 setting there is no Supabase fallback.
- Staff discard of unsent images only deletes paths that `support_admin_unattached_paths` reports as not attached to a ticket. Customer cleanup runs only on a definite refusal and only touches objects uploaded in that same request.
- Hidden bidi/zero-width characters: owner decision is to reject them, not strip them (F5).
