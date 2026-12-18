# Product reviews (design)

Status: design only, no code. Owner decisions are final (see shop-product-page-plan.md item 2, shop-pending-decisions.md D-review). Copy (pt-PT, en, es) drafted later by the owner/lawyer.

## 1. Rules (owner, final)

| Rule | Value |
|---|---|
| Who reviews | Buyers only, one review per purchased **order line** (`order_items`); a repeat purchase allows a new review |
| Email | One, 24 h after delivered (`REVIEW_EMAIL_DELAY_HOURS = 24`), no reminder, kind **marketing** (consent + unsubscribe) |
| Excluded | Refunded or cancelled lines: no email; token invalidated if the refund comes after sending |
| Content | Rating 1-5 + text. No photos at launch |
| Display | First name only; option to publish anonymously |
| Lifecycle | `pending` -> `approved` / `rejected` (reason stored); only approved are public; no edit; customer may delete own (erasure removes text) |
| Token | Single use, 60 days (`REVIEW_TOKEN_TTL_DAYS = 60`), bound to the order line, no account |
| Average | Shown only at >= `REVIEW_MIN_COUNT_FOR_AVERAGE` (proposed **5**, owner may change). `aggregateRating` JSON-LD only with approved reviews, same threshold |
| Moderation | ERP, next to orders, new permission |

## 2. Evidence

### 2.1 Delivered signal
| Fact | Evidence |
|---|---|
| `delivered` comes from the Gelato webhook, confirmed against the provider (forged delivered is rejected) | `supabase/migrations/20270202002400_pod_webhook_confirm.sql:3-9,59-76`; `pod_orders.state` includes `delivered` |
| Customer stage `delivered` also when `orders.status = 'completed'` (manual path) | `20270222000100_order_customer_stage.sql:40` |
| `delivery_notice` is enqueued per milestone with key `pod_milestone:<pod_id>:delivered` through `shop_email_enqueue`; recipient = latest `shop_checkouts.customer_email`, else `customers.email`; skipped when order cancelled | `20270222000100_order_customer_stage.sql:140-175`; template id `src/lib/shared/email/types.ts:14` |
| Idempotency exists via the dedupe key in `shop_email_enqueue` | same file, enqueue call |

Trigger design: in the same function where the delivered milestone is enqueued, also insert a `review_requests` row (`unique(order_item_id)`, `on conflict do nothing`) with `due_at = now() + 24 h`. A scheduled job (see `docs/espacos/scheduled-jobs-and-cron-api.md`) selects due rows, applies eligibility, mints the token and enqueues the email with key `review_request:<order_item_id>`. A repeated webhook hits the unique constraint and the dedupe key: exactly one email. Manual `completed` orders without a pod delivered event: owner decision, default = no review email (only the POD signal triggers).

### 2.2 Marketing consent: GAP
| Fact | Evidence |
|---|---|
| Consent is stored only in `newsletter_subscribers` (status `active`, `consent_text_version`, `consented_at`, keyed by `email_norm`) | `20270202001600_newsletter.sql:37-52` |
| Captured only via the newsletter form/page, sign-in chooser and account settings; `NewsletterConsentField` used in `settings-newsletter.tsx` and `sign-in-chooser.tsx` | `src/components/site/shop/account/` |
| **Checkout has no consent field** | no match for newsletter/consent in `checkout-form.tsx` and siblings |
| Link to order customer is possible by email: `newsletter_subscribers.email_norm = lower(order recipient email)` and `status = 'active'` | recipient email resolved as in 2.1 |

Consequence: today only customers who joined the newsletter (same email) would get the review email. Guest buyers who never subscribed get none. Minimal addition (owner + lawyer decision, O-consent): an **unticked** optional checkbox at checkout "Receive review requests and news by email", which calls the existing join/confirm flow (`newsletter_*` function with `p_consent`, source `checkout`, versioned consent text, double opt-in). Without it, review volume depends on newsletter signups. Alternative to raise with the lawyer: treat the review request as transactional (rejected by owner: marketing it stays).

### 2.3 Email job reuse
| Fact | Evidence |
|---|---|
| Handler picks kind via `kindOf(template)`, default transactional; marketing is supported | `src/lib/shared/jobs/email-send.ts:170,269,378` |
| Suppression check before send by kind (hard bounce, complaint, unsubscribe) | `email-send.ts:379`, `email-suppression.ts:75` |
| Unsubscribe token + `List-Unsubscribe` header already built | `email-send.ts:213-220,264`, `src/lib/shared/email/headers.ts`, `newsletter-unsubscribe-token.ts` |
| Provider idempotency key = job id | `email-send.ts:387` |
| No RFC 8058 one-click POST yet (page route only) | `docs/espacos/email-delivery.md:21` |

Reuse: add template `review_request` (new `EmailTemplate`, map to `EmailKind.Marketing` in the kind resolver, golden text in `src/lib/shared/email/__golden__`). Send-time guard: re-check active consent, not suppressed, line not refunded/cancelled, token not invalidated. Gap to close for marketing: one-click POST unsubscribe (email-delivery.md); owner/lawyer to confirm before launch.

## 3. Data model (all RLS closed, no direct grants)

| Table | Key columns | Constraints |
|---|---|---|
| `review_requests` | `id`, `order_item_id` FK, `due_at`, `sent_at`, `status` (`scheduled`,`sent`,`skipped`,`void`), `skip_reason`, `token_hash bytea`, `token_expires_at`, `token_used_at` | `unique(order_item_id)`; token minted at send time; only the SHA-256 hash is stored (raw token only in the email) |
| `product_reviews` | `id`, `order_item_id` FK, `product_id`, `variant_id`, `rating smallint`, `body text`, `display_name text` (first name or null = anonymous), `locale`, `status` (`pending`,`approved`,`rejected`), `rejection_reason`, `moderated_by`, `moderated_at`, `created_at`, `version` | `unique(order_item_id)`; `check(rating between 1 and 5)`; `check(char_length(body) between 1 and 2000)` (named constant); reason required when rejected |

Notes:
- Order items and orders are snapshots; reviews reference `order_items` with `on delete restrict` (orders are not deleted). Customer delete = `delete from product_reviews` (hard delete removes text; request row keeps `token_used_at` so the line cannot be reviewed again, owner may revisit). No customer id stored, so account erasure leaves nothing linkable except the order line.
- First name is derived server-side from the order recipient at submit time, never trusted from the browser.
- Void trigger: when a refund/cancel is recorded for the line, set request `void` and clear `token_hash` (hook in the refund/cancel functions; critical).

### Functions (security definer, `search_path = public, pg_temp`, `revoke all ... from public, anon, authenticated`; grant execute to `service_role` for public ones)
| Function | Caller | Purpose |
|---|---|---|
| `review_request_schedule(order_item)` | internal (called from delivered path) | insert request row |
| `review_request_dispatch(limit)` | job (service_role) | pick due, check eligibility and consent, mint token, enqueue email |
| `review_token_peek(hash)` | service_role | validate (unused, unexpired, not void) and return product title, variant, first name; no PII beyond that |
| `review_submit(hash, rating, body, anonymous)` | service_role | atomic: consume token, insert pending review; second use fails |
| `review_delete_own(hash)` | service_role | delete by a still-valid or dedicated delete token (decision: delete link is in the email footer / confirmation; see questions) |
| `product_reviews_public(product, limit, offset)` | service_role | approved rows only: rating, body, display name, date; plus `count`, `average` |
| `review_admin_list/approve/reject` | authenticated, `has_action(...)` | moderation, version-checked |

Rate limiting: reuse `allowed()` (`src/lib/site/shop/rate-limit.ts`) keyed by IP hash on peek and submit (e.g. 10 per 10 min) and per token hash; constant-time hash lookup; same error for unknown, used and expired token (no enumeration).

### Permission
New catalog entries in `src/lib/shared/auth/actions.ts` (next to `orders.*`, line ~56-64) and SQL, **not auto-assigned** (`docs/fundacoes/roles-and-actions.md`; the `admin` role passes via `is_admin()`):
`Action.Orders.ModerateReviews = "orders.moderate_reviews"` (list/approve/reject/delete). `npm run check:consistency` must pass.

## 4. Surfaces

| Surface | Design |
|---|---|
| Review form route | Public, `src/routes/(site)/_store/$lang/review.tsx` (token in query, `noindex`, no-referrer). States: invalid/expired/used, form (stars, text, anonymous toggle), thanks (says "pending approval"). pt-PT, en, es copy in `shop-texts` style constants |
| Product page | Section in `product-detail.tsx`: approved list (first name or "Anonymous", stars, date, text), paginated; average and count only when count >= threshold; below threshold show list/count without average |
| SEO | `aggregateRating` in `src/lib/site/shop/seo.ts` only when approved count >= threshold; `seo-specialist` review |
| ERP moderation | Screen next to orders (ERP space, orders area): tabs pending/approved/rejected, approve, reject with required reason, delete. Reads/writes via the admin functions only |
| Customer delete | Link in the review-confirmation page/email -> `review_delete_own` |

## 5. Migrations (new files, never edit existing)
| # | Content |
|---|---|
| M1 | `review_requests`, `product_reviews`, RLS enabled, no policies |
| M2 | Permission SQL + `review_admin_*` functions |
| M3 | Schedule hook in delivered path (recreate the milestone function) + void hooks in refund/cancel |
| M4 | `review_request_dispatch`, `review_token_peek`, `review_submit`, `review_delete_own`, `product_reviews_public` (service_role grants) |
| M5 | `review_request` email template support (job kind) + checkout consent capture (if approved) |
| M6 | Summary aggregates (count/average) function |

## 6. Phased tasks
Critical = CLAUDE.md section 4 customer data; needs `security-analyst` and `data-integrity-auditor`, plus `code-reviewer`.

| Phase | Task | Critical | Parallel |
|---|---|---|---|
| 0 | Owner/lawyer: consent at checkout, privacy and review terms | decision | - |
| 1 | T1 tables + constraints (M1) | CRITICAL | with T2 |
| 1 | T2 permission in actions.ts + SQL + consistency (M2) | no (consistency check) | with T1 |
| 1 | T3 constants + types + zod schemas | no | with T1/T2 |
| 2 | T4 schedule hook on delivered + void hooks on refund/cancel (M3) | CRITICAL | after T1 |
| 2 | T5 token + submit/peek/delete/public-read functions (M4) | CRITICAL | after T1; parallel with T4 |
| 2 | T6 consent capture at checkout (M5) | CRITICAL | parallel with T4/T5 |
| 3 | T7 `review_request` template (pt/en/es), marketing kind, dispatch job, one-click unsubscribe | CRITICAL (consent, suppression) | after T4/T5 |
| 3 | T8 ERP moderation screen | no | after T2; parallel with T7 |
| 3 | T9 public review route + rate limiting | CRITICAL (public write, token) | after T5 |
| 3 | T10 product-page list, average, threshold | no (reads function) | after T5; parallel with T9 |
| 4 | T11 `aggregateRating` JSON-LD | no (`seo-specialist`) | after T10 |
| 5 | T12 tests (token single use/expiry, one email on repeat webhook, two lines two reviews, third refused, refund voids, consent required) via `test-designer`; independent review of all critical tasks | - | - |

## 7. Remaining owner questions
| # | Question | Recommended |
|---|---|---|
| 1 | Add an unticked, optional consent checkbox at checkout (double opt-in), otherwise only existing newsletter subscribers get the email? (owner + lawyer) | Add it |
| 2 | Orders marked `completed` manually (no Gelato delivered event): send the review email? | No, only the provider delivered signal |
| 3 | After the customer deletes a review, may the same line be reviewed again? | No, one attempt per line |
