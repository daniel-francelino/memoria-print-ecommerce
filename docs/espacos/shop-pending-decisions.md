# Shop: pending owner decisions

Status: living list. Work continues with the default shown; the owner reviews and corrects at the end. Decided items stay for traceability.

## Decided by owner

| Id | Topic | Decision |
|---|---|---|
| D-R4 | Late payment after unpaid order expired | Manual review, refund proposed by default |
| D-O1 | Unpaid order lifetime | 24 h (Stripe Checkout session maximum). Sweep grace stays at the default below |
| D-O3 | Retention of unpaid expired/failed orders | 90 days, then personal data is scrubbed |
| D-O5 | Expired / failed | New order statuses, not derived labels |
| D-limit | Max awaiting orders per account | 5 |
| D-poll | Return page waiting for the webhook | Poll up to 60 s, then "confirming payment" with link to the account |
| D-list | ERP awaiting list | Own route under orders, not a tab |
| D-roles | Who sees the awaiting list and resolves review cases | Administrators only. `orders.view_awaiting` and `orders.resolve_awaiting` are granted to no role. The system `admin` role passes every `has_action` check (`is_admin()`), so administrators already have both; nothing to assign. Other roles stay without them |
| D-method | Async payment methods at launch | Card and wallets only. MB Way, Multibanco and transfer stay off until their deadlines are confirmed in Stripe and a per-method TTL exists |
| D-pay | Who may pay or resume an unpaid order | Signed-in account that owns the checkout only; never `public_code` alone, no email-proof path |
| D-window | Unpaid expired/failed orders visible in the account | 30 days (personal data scrubbed at 90) |
| D-dup | Two late payments on one order (`duplicate_charge` blocks refunding both) | Keep the block. Finance procedure: resolve the exception first, then refund |
| D-legacy | Late payment on an expired checkout with no order (legacy path, flag off) | Unchanged: still honoured as today; manual review (R4) applies only to orders created before payment |
| D-lateemail | Customer email on a late payment | Send one email after staff decide (refund requested or order accepted), never before. Copy to write (pt-PT) |
| D-scrub | Scrub of checkout PII at 90 days | Authorized: add `scrubbed_at` and a controlled redaction path in `shop_checkouts_guard`, subject to security review |
| D-review | Review email | One per delivered order line, no reminder, sent 24 h after delivery, marketing consent required, no review for refunded or cancelled lines, first name only |
| D-grace | Sweep grace after expiry | Keep 15 min |
| D-cap | Abandoned checkouts hold cap slots 24 h | Accepted for now |
| D-blocks | Product page details, learn more, comparison, size guide | Reusable content blocks (rich text, image) assigned per category only, no product override, hidden when absent, pt/en/es at launch, assistant drafts and owner approves. Design: `docs/design/product-content-blocks.md` |
| D-fav | Favorite count | Show only at 10 or more, aggregate only, cache 1 h; security-analyst review required before build |

## Open, working default assumed

| Id | Topic | Default used | Needs |
|---|---|---|---|
| O-grace | Sweep grace after expiry | 15 min | Owner |
| O-sched | Who calls `/api/jobs/tick` on a schedule | Owner: a separate project, "Memoria Print API", makes the calls that run the jobs (outside this repo, not inspected). No `pg_cron`/`pg_net` work needed. Before the flag goes on in production, confirm in that project: it calls `POST /api/jobs/tick` every 1-2 min in each environment, with the tick secret, and alerts on failures. This repo registers the new `shop.expire` job kind itself, so that API needs no change if it only calls the tick | Owner (verify in the API project) |
| O-cap | Abandoned unpaid checkouts hold `shop_cap_reached` slots for 24 h | Accepted for now; revisit if the cap is hit | Owner |
| O-gap | Order number gaps | Number assigned at payment; gaps after rollback still possible | Accountant |
| O-consent | Review email counts as marketing | Needs recorded marketing consent at checkout (verify where captured) | Owner + lawyer |

## Owner actions (not decisions)

| Action | Why |
|---|---|
| Run `npx supabase db reset` locally, then `npm run check:consistency`, `npm run db:types` (diff must be empty), tests `L105`, `L106`, `L88` | Clean-db proof of the amended migration `20270223000100` and `20270223000200`. Agents never reset your local data |
| Decide what to do with legacy SQL tests `L31`, `L32`, `L39`, `L99`, `L104` (fail on setup unrelated to this work: grants, stricter `ship_to`, legal version, phone rule) | Test debt, not caused by this flow |

## Known gaps to close before the flag goes on in production

| Gap | Note |
|---|---|
| Retention scrub of checkout PII (email, name, phone, ship_to, ip hash) after 90 days | Authorized (D-scrub); implementation and security review pending. Until done the scrub only clears `orders.delivery_address` and `orders.notes` |
| Customer email for a late payment | Decided (D-lateemail); email job and pt-PT copy still to build (owner approves copy). No "staff decided" event exists yet; needs one emitted by `shop_checkout_review_resolve` / refund request |
| Scheduler must enqueue `shop.expire` every 10 min | Resolved in code: `memoria-print-api` already ticks every 1 min; pg_cron `shop-expire` (migration `20270223001000`, bucketed key) enqueues the job. Pending: apply the migration to prod and confirm `memoria-print-api` is deployed with the prod secret |
| Checkout PII readable by any role with `shop.view` (RLS `read shop checkouts`, pre-existing), including awaiting/expired/failed checkouts | Security L2: restrict the policy or treat `shop.view` as a PII permission; not changed |
| Concurrency tests (two sessions, settle vs sweep, concurrent begin) | Manual or pgbench; not automated |
| `shop.purge` now expires checkouts Stripe-first with a 15 min grace, flag on OR off | Safer, but it changes the legacy (flag off) sweep: the old `shop_checkouts_expire_due` is no longer called by the purge job. Owner awareness only |
| Superseded Stripe sessions that failed to expire are retried by `shop.expire_stale` | If the process dies before the retry job is enqueued, the ids are lost; closing it needs SQL that scans sessions of expired checkouts |

## Open, no default (not started)

| Topic | Needed |
|---|---|
| Favorite count: wording; confirm migration `20270202001000` applied; security-analyst review | Owner + security-analyst |
| Reviews: photos allowed, size, retention; moderation owner and space; edit after publish; token expiry | Owner |
