# Shop reviews: open questions for the owner

Status: living list. Work continues with the default shown; the owner reviews one by one and corrects. Design: `docs/design/product-reviews.md`.

## Decided

| Topic | Decision |
|---|---|
| Who reviews | Buyers only, one review per order line; repeat purchase allows a new review |
| Email | 24 h after the provider delivered signal, no reminder, marketing kind, only active newsletter subscribers matched by email |
| Photos | None at launch |
| Moderation | ERP next to orders, permission `orders.moderate_reviews` (assigned to no role) |
| Edit / delete | No edit; the customer can delete; one attempt per line (tombstone) |
| Link | Single use, 60 days, stored as hash |
| Name | First name only, or anonymous |
| Average | Shown from 5 approved reviews (named constant) |
| Review link token | Move to the URL fragment (#) and disable click tracking for this template (Q11). Built: the email link is `/{lang}/review#token=...`, the page reads and clears the fragment. Click tracking is an account-level Brevo setting: turn it off in the Brevo dashboard (owner) |
| One-click unsubscribe | Build the signed POST route and `List-Unsubscribe-Post` for newsletter and review mails (Q2). Built: `/api/email/unsubscribe` (POST one-click, GET redirects to the page); the `List-Unsubscribe` header of the newsletter and review mails points to it |
| Delete on used link | Keep: delete only right after submitting (Q5) |
| Favorite count | Exact number, no rounding |

## Open questions

| # | Area | Question | Default used | Recommended |
|---|---|---|---|---|
| 1 | Refunds | A partial order-level refund (not tied to a return or line cancel) voids no review request, because `payment_refunds` has no line allocation. Should a partial refund also block review of the refunded goods? | Partial refund voids nothing; full refund voids all lines; returns and line cancels void per line | Keep, unless refunds get line allocation |
| 2 | Email | One-click unsubscribe (`List-Unsubscribe-Post`) needs a POST endpoint; none exists, `/newsletter/unsubscribe` is a page. Build a signed POST route for the newsletter and review mails? | Decided: built, one-click POST route plus `List-Unsubscribe-Post` | Done |
| 3 | Email | Review mails are marketing but sent from the transactional-style handler; the subscriber id in the payload resolves the unsubscribe link. Confirm the review mail may go through the Brevo marketing transport (300/day shared cap). | Marketing kind, Brevo | Keep; revisit if volume nears the cap |
| 4 | Review form | The review link path is `/{lang}/review` in all languages (not localised like `/pt/sacola`), so the email can build it without the path translator. Localise it (e.g. `/pt/avaliar`)? | Not localised, constant `reviewPagePath` in shared `store-paths.ts` | Keep; the page is noindex and reached only by email |
| 5 | Review form | A used or expired link shows one generic "no longer valid" page (no enumeration), so a customer who reopens the email after reviewing cannot reach the delete button. Show the delete option on a used link? | Delete offered only on the thanks screen right after submitting | Keep unless support receives delete requests; the email could carry a separate delete link |
| 6 | ERP moderation | `review_admin_list` returns no total count and no search or product filter, only rows ordered oldest first, so the screen has no page total, no search and no tab counters. Add a count and filters to the SQL? | Fetch page size + 1 to know if a next page exists; Anterior/Seguinte only; no counters | Add `total` plus optional product filter in a later migration if volume grows |
| 7 | Unsubscribe | The newsletter unsubscribe deletes the subscriber row; no row is added to `email_suppressions` because that table is keyed by an app-side HMAC the SQL cannot compute. The send-time check (`review_request_live`) drops the queued review mail when the subscriber is gone. Also write a marketing suppression on unsubscribe? | Live check on the subscriber row only | Keep; a suppression would also have to be cleared on re-subscribe |
| 8 | Sweep | `review_request_sweep` schedules requests for lines delivered in the last 14 days that have none, so a buyer who subscribed after delivery can still get one. Restrict to lines delivered while subscribed? | Window of 14 days, consent checked at sweep time | Keep |
| 9 | Dispatch | After 3 failed attempts (dispatch error or failed send) a request is parked as skipped (`dispatch_error` / `send_failed`) and never retried. Add an ERP view to re-queue them? | Parked, no UI | Decide with volume data |
| 10 | Erasure | Erasure matches the account's lines by the order e-mail (`review_request_email`), so reviews on guest-era orders with the same address are tombstoned too. L123 does not cover `customer_account_erase` (needs a customer session). | Match by e-mail | Keep; add a session-based erase test |
| 11 | Review link privacy | The review token is in the URL query, so it appears in edge logs and in Brevo click tracking (security review L1). Move it after the # (fragment), which neither the server nor click tracking receives, and read it client side? | Decided: fragment (built) | Turn off Brevo click tracking in the dashboard |
| 12 | Email retry | Rule for an unclear send failure (job out of attempts, provider may have accepted): the request is re-queued with a new token (1 h later, up to 3 attempts), the earlier token stays valid until the new one is used, the request is deleted/voided, or it expires; both can open the form, the first use wins. The provider idempotency key is stable per line (`review_request:<item>`), but the Brevo sender does not forward it, so a duplicate mail is possible; it is harmless (same review, one use). Only one earlier token is kept: a second unclear failure drops the first. Accept? | As described | Keep; add Brevo-side dedupe only if duplicates show up |
| 13 | Sweep | The sweep walks delivered lines (last 14 days) with a persisted cursor, 200 lines per run, wrapping after the last batch; a failing line is logged and skipped. A line that becomes eligible (buyer subscribes) is picked up only on the next wrap. Is the delay acceptable at volume? | Cursor, 200 per run | Keep |
| 14 | Tests | L124 builds delivered pod orders with `session_replication_role = replica` (guards and FK checks off, check constraints still hold) and a fake `print_file_id`. Prefer the real claim flow (`pod_send_claim`) like L62? | Replica fixture | Keep; it isolates the sweep from the delivered trigger |

## Also needs the owner (not code)

| Item | What | Note |
|---|---|---|
| Copy to approve | Review request email (pt-PT, en, es), review form (`reviewForm`), reviews list (`reviewsList`), favorite count line (`favorites.savedBy`), product content block drafts | All in `shop-texts.ts` and `templates.ts`; drafts for the blocks (T8) still to be written |
| Lawyer | Is a review request email to confirmed newsletter subscribers allowed as marketing? Privacy notice and review terms | Consent lives only in `newsletter_subscribers` (double opt-in) |
| Production | Review migrations `20270223002000` to `20270223003300` | Applied to production |
| Favorite count | Show rounded counts ("10+", "20+") instead of the exact number? | Exact number is built; rounding makes guessing one person's favorites harder |
| Browser check | Product page (details, learn more, comparison, size guide, favorites, reviews), CMS blocks screen, ERP review moderation, public review form at 360 px | Nothing was opened in a browser |
| Ops | `memoria-print-api` deployed with the production tick secret | Needed for every queued job, including review emails |
