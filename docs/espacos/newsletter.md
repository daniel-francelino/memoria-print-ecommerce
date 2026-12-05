# Newsletter (public homepage)

Status: implemented (migration `20270202001600_newsletter.sql`, not yet applied). Decisions recorded 2026-12-03: double opt-in, admin in `/admin/site/newsletter`, delete on unsubscribe, 14-day pending purge, locales pt-PT/en/es.

Deployment order: apply the migration before the code (`shop.purge` calls `newsletter_purge`). Unsubscribe links are derived (HMAC of the subscriber id with `IP_HASH_SECRET`), so a campaign sender can rebuild them and set `List-Unsubscribe`; see the migration header. Export the list right before each send and never reuse an old file.

## 1. Problem and value

- Visitors who like the prints have no way to hear about new collections or prints except by visiting again.
- The owner wants to send news to people who opted in, from the store's own list.
- Decided by the owner: emails are stored in our own database (Supabase). The sending provider (e.g. Mailchimp, Brevo) is not chosen. The list must be exportable.

## 2. Placement

- Home block `newsletter` (CMS block, same pattern as other home blocks).
- Order: after the benefits strip, before the final invitation (`invite`, `docs/design/ecommerce-homepage.md` section 3, item 10).

## 3. User stories

| ID | Priority | Story |
|---|---|---|
| US-N1 | Must | As a visitor, I leave my e-mail and tick a consent box to receive news, so I hear about new prints. |
| US-N2 | Must | As a visitor, I confirm my e-mail by link (double opt-in), so nobody signs up someone else's address. |
| US-N3 | Must | As a subscriber, I cancel with one link in any e-mail, so I stop receiving news at once. |
| US-N4 | Must | As an owner/admin with permission, I list subscribers and export them as CSV, so I can move the list to any sending provider. |
| US-N5 | Must | As a subscriber, I ask for my data to be erased, so my rights under GDPR/LGPD are respected. |
| US-N6 | Should | As an owner, I edit the block texts per language (pt-PT, en, es) in the CMS. |
| US-N7 | Should | As an admin, I see counts by status and locale without seeing more personal data than needed. |

## 4. Acceptance criteria

**Visitor**
- The consent checkbox is unchecked on load. Submit is disabled until the e-mail is valid and the box is ticked (same rule as `waitlist-form.tsx`).
- Submit with a valid e-mail and consent returns one neutral message, whether the address is new, already pending or already active: "Verifique seu e-mail" (text per language). No response reveals whether an address exists.
- The confirmation link activates the subscription and shows a success message. An expired or used link shows an error and offers to subscribe again.
- Every sent e-mail (when the sending feature exists) carries an unsubscribe link. Unsubscribe takes effect with one click, without login, and shows a confirmation.
- Honeypot field filled: nothing is stored, the response looks like a success.
- More than the limit per IP and per e-mail in the time window: the response is "Muitas tentativas" and nothing is stored.
- Keyboard-only and screen-reader use: label, error text linked with `aria-describedby`, status message announced (`role="status"`), focus moves to the success message.
- Mobile first: form usable at 360 px width, no horizontal scroll, touch targets at least 44 px.
- No text uses "compre", "promoção" or "exclusivo". Copy is pt-PT, en and es, and does not claim sending frequency or content unless the owner confirms it.

**Owner/admin**
- Only users with the new permission (section 7) see the list and the export. Others get no data and no export link.
- The CSV contains only the fields in section 5 (no IP, no token hashes). Cells starting with `=`, `+`, `-` or `@` are escaped against CSV injection.
- Each export writes an audit record (who, when, row count, filter). Audit mechanism to be confirmed.
- Filters by status and locale; the export respects the filter.

**Data**
- Re-submitting the same e-mail in any case or with spaces never creates a second row (normalized key).
- Writes only through SECURITY DEFINER functions. Direct table access is denied to `anon` and `authenticated`.

## 5. Data model [SCHEMA — needs approval]

Table `public.newsletter_subscribers` (one row per normalized e-mail, whole store):

| Column | Type | Rule |
|---|---|---|
| `id` | uuid pk | default `gen_random_uuid()` |
| `email_norm` | text not null | trimmed, lower-case, 3 to 254 chars, `^[^@\s]+@[^@\s]+$`; unique |
| `status` | text not null | `pending`, `active`, `unsubscribed`; check constraint |
| `locale` | text not null | `pt-PT`, `en`, `es` (check; pt-BR open, see section 11) |
| `source` | text not null | origin key, e.g. `home_newsletter`; check list |
| `consent_text_version` | text not null | key of an immutable text in code |
| `consented_at` | timestamptz not null | set at join |
| `confirmed_at` | timestamptz null | set on confirmation |
| `unsubscribed_at` | timestamptz null | set on cancellation |
| `confirm_token_hash` | text null | HMAC-SHA256 hex (64), unique where not null; cleared on confirm |
| `unsubscribe_token_hash` | text null | HMAC hex (64), unique where not null |
| `created_at`, `updated_at` | timestamptz | default now() |

- No IP, no user agent, no name, no free-text in this table.
- Indexes: unique `email_norm`; unique partial on each token hash; index on `(status, created_at)` for listing and purge.
- RLS on, no policy, `revoke all` from `public, anon, authenticated`, as in `shop_waitlist`.
- Functions (new migration, the existing waitlist migration is not edited): `newsletter_join(email, locale, source, consent_version, consent, token_hash)`, `newsletter_confirm(token_hash)`, `newsletter_unsubscribe(token_hash)`, `newsletter_erase(token_hash or email, actor)`, `newsletter_list(filter, limit, offset)` for admin, `newsletter_export(filter)` for admin, `newsletter_purge(limit)` for the retention job.
- Join with an existing row: same neutral answer; only refresh the token hash when `pending`. Never change `consented_at` of an active row.
- Erasure removes the row. If the owner wants to keep an opt-out record to avoid re-subscribing by mistake, keep a salted hash only (decision, section 11).

## 6. Requirements: GDPR/LGPD

| Topic | Requirement | Status |
|---|---|---|
| Legal basis | Consent (GDPR art. 6(1)(a); LGPD art. 7, I) for marketing e-mails. Not bundled with checkout or account consent. | Confirm with lawyer |
| Explicit consent | Unchecked box, own sentence, no pre-selection, not a condition for buying or using the site. | Required |
| Proof | Store `consented_at`, `consent_text_version`, `locale`, `source`. Text versions are immutable in code: never edit a published text, add a new version. | Required |
| Minimization | Only e-mail, locale, source and dates. No IP in the table; rate-limit counters keyed by hash with short TTL. | Required |
| Double opt-in | **Recommended: yes.** Proof of ownership, cleaner consent record, lower abuse. Cost: needs a transactional e-mail sender, which does not exist yet (the waitlist has the same gap: no `email.send` handler). | Owner decides |
| Cancellation | One-click link in every e-mail; token-based; takes effect immediately. | Required |
| Retention | Pending (unconfirmed) rows: delete after N days (seed 14, same as waitlist). Active rows: while subscribed. Unsubscribed: delete or keep salted-hash suppression record. | Owner + lawyer |
| Erasure | Subscriber can request erasure by the token link or by a support request; admin erase function; done within the legal deadline. | Required |
| Transfers | If the chosen provider is outside the EU/Brazil, DPA and transfer mechanism are needed. | Before provider choice |
| Records | Keep a short log of consent withdrawals and erasure requests (counts and dates, no e-mail in logs). | Owner decision |

## 7. Admin

- **New permission(s)** in the catalog only, not auto-assigned: `Action.Newsletter.View` (`newsletter.view`) and `Action.Newsletter.Export` (`newsletter.export`). Do not reuse `data.export` (it is part of other roles, e.g. a future accountant role, and is broader than this list). Assignment to roles is the owner's decision.
- **Where:** [to decide] CMS area under `/admin/site` (next to `site.requests`) or ERP customers area. Recommended: `/admin/site` because the form is a CMS block, but the list is personal data and could be better in ERP. Owner to choose.
- Listing: columns e-mail, status, locale, source, created date. Export button with filter.
- Logging: export audit (section 4).
- No admin public route; no `Action.*` check on public pages.

## 8. Surfaces

**Block `newsletter` (CMS):** fields `title`, `text`, `buttonLabel`, `consentText`, `successText`, `errorText`, `tooManyText`, each `{pt, en, es}`, all required in each language (or the block is hidden). Reuse `src/components/shared/ui` (Button, Input, Checkbox, Label) and the waitlist form structure.

**States**
- Empty (initial): form with unchecked consent, submit disabled, hint text.
- Sending: button text changes, form disabled, `aria-busy`.
- Success: neutral "check your e-mail" message, focus moved to it.
- Error: validation message next to the field; server error message in `role="alert"`.
- Too many attempts: message, nothing stored.
- Already subscribed: same neutral success text as a new subscriber (no enumeration). This replaces a separate "already subscribed" state.

**Confirm and unsubscribe pages:** public, token in URL, same states (confirmed, invalid/expired, unsubscribed).

## 9. Out of scope (now)

- Sending campaigns, templates, scheduling, bounce handling, provider sync.
- Choice of sending provider and DPA.
- Automatic link to customers or orders (subscribers are not customers unless they opted in separately; no merge).
- Sending the confirmation e-mail: depends on a transactional e-mail sender (separate item, shared with waitlist).
- Turnstile/CAPTCHA (owner-pending item already in waitlist; use the same decision).
- Segmentation by market or product interest.

## 10. Dependencies, risks, implementation steps

**Dependencies:** CMS block system (live), `has_action` and permission catalog, HMAC helper and rate-limit helper in `src/lib/shared/supabase/service.server` (used by waitlist), a transactional e-mail sender (needed for double opt-in), owner decision on provider and retention, lawyer review of consent text.

**Risks**
- Double opt-in without a sender: blocks the feature. Mitigation: ship the sender first or accept single opt-in with written risk.
- Consent text drift: edits without versioning break proof. Mitigation: immutable versions.
- Export leak: CSV in shared drives. Mitigation: permission, audit, owner guidance.
- Provider lock-in: export must be complete (status, consent dates, locale).
- Spam abuse: rate limit, honeypot, Turnstile later.
- Existing copy issues (see section 11, item 8) must not be copied.

**Steps (order, relative effort)**
1. Owner decisions in section 11. (S)
2. Lawyer review of consent and retention text. (S, external)
3. Migration (new file, next free timestamp at approval): table, indexes, RLS, functions, settings keys. (M)
4. Permission catalog entries `Newsletter.View` and `Newsletter.Export`, SQL mirror, `npm run check:consistency`. No auto-assignment. (S)
5. Server functions with rate limit, honeypot, neutral answers, same pattern as `waitlist.ts`. (M)
6. Confirm and unsubscribe public pages. (S)
7. CMS block schema, renderer, editor fields, pt/en/es texts. (M)
8. Admin list and CSV export with audit. (M)
9. Erasure and purge job. (S)
10. Validation: `npm run typecheck`, `npm run lint`, `npm run check:consistency`, `npm run db:types` after migration, `npm run format:check`; browser check at 360 px. Propose a test for the join/confirm/erase logic (`test-designer`) before calling it done; no automated test suite exists yet.
11. Sender integration for confirmation e-mail and unsubscribe header (separate item).

Critical-zone note: none of the e-commerce critical zones (checkout, Stripe, Gelato, refunds) is touched. Personal-data handling is a sensitive area: run `security-analyst` review on the migration and functions.

## 11. Priority and open questions

**MoSCoW:** Must: US-N1 to N5 with double opt-in or the documented single opt-in decision. Should: US-N6, N7. Could: segmentation, preference by topic. Won't now: campaigns, provider integration.

**Open questions for the owner**
1. Double opt-in: yes (recommended) or single opt-in? If single, accept the risk in writing.
2. Sending provider: when is it chosen, and is a DPA needed for the chosen one?
3. Retention: pending rows (14 days proposed), active rows, unsubscribed (delete or keep suppression hash)?
4. Where do admins see and export the list: `/admin/site` or ERP customers area?
5. Which roles get `newsletter.view` and `newsletter.export`? (Not auto-assigned.)
6. Locales: pt-PT, en, es as in the store direction? The existing `SHOP_LOCALES` also includes pt-BR. Confirm.
7. Does the newsletter promise a sending frequency or content type? Copy stays generic until confirmed.
8. Existing waitlist consent text (`src/lib/site/shop/waitlist-types.ts`) reads as pt-BR ("Aceito", "meu", "avisada") and is not pt-PT. The read output also showed replacement characters in some accented words (e.g. policy label). Verify encoding and copy before reusing that text as a model.
9. Is an audit table for exports already planned? (Not found in the migrations reviewed.)
