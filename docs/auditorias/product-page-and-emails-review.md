# Review: product content blocks, two customer emails, favorite count

Date: 2026-12-18. Read-only static review (no tests, typecheck or SQL executed). Note: `git status` showed the work as already committed (HEAD 8e963ae and earlier). Migrations 1100-1600 are applied in production; 1700 is not. Any SQL fix below must be a NEW migration.

Counts: High 0, Medium 3, Low 6.

## Verdicts

| Area | Verdict |
|---|---|
| A. Content blocks (SQL, CMS, shop join) | Approve with changes (M1, L1-L4) |
| B. Emails (late payment, payment reminder) | Approve with changes (M2, M3, L5) |
| C. Favorite count | Approve (L6 residual); all 8 must-fix items from `favorite-count-security.md` are met |

## Findings (ranked)

### M1. CMS category list needs unrelated permissions (known risk, confirmed)
`src/lib/cms/content-blocks/content-blocks.functions.ts:27` reads `product_categories` directly with the caller's client. RLS there needs categories.view/products.view/variants.view, so a user with only `site.view`/`site.catalog` gets `categories.error` and the whole screen fails (line ~30).
Fix: new migration adding `site_block_categories_list()` (security definer, `has_action('site.view')`, returns `id, name`, revoke from public/anon, grant to authenticated) and call it via rpc. No change to existing migrations.

### M2. Reminder link lands on the orders list and drops its own query
`email-send.ts:242` builds `/account/orders?checkout=<uuid>`. The sign-in redirect is fine: `safeReturnTo` keeps `parsed.search` (`account-paths.ts`) and the `_auth` route redirects with `location.publicHref`. But `routes/(site)/_store/$lang/account/_auth/index.tsx` `validateSearch` keeps only `passwordSaved`, and nothing under `account` reads `CHECKOUT_PARAM` (only `thanks.tsx`). So "pay again" is just the order list; the customer must find the order and open it (where `PayNowButton` lives in `unpaid-order-detail.tsx`). Not a security bug, but the link is not the promised deep link.
Fix (TS only): either link to `accountOrderPath(lang, orderCode)` (public_code is only shown behind login, so no leak; the checkout uuid stays out of the URL) or make the orders route read `checkout` and redirect to the matching order. Decide which; the doc says uuid, but the page ignores it.

### M3. Reminder can fire while the customer is mid-payment
`shop_payment_reminder_live` (1600) checks order awaiting_payment, checkout state in (created, awaiting_payment) and not expired, but not whether a `payment_sessions` row is pending/processing. A customer who started Stripe and is still on the page at +1h gets "pay again". Low harm (one email, no double charge since the webhook settles), but it is confusing.
Fix: new migration `create or replace` of `shop_payment_reminder_live` adding `and not exists (select 1 from payment_sessions s where s.checkout_id = k.id and s.state in (<in-flight states>))`. Confirm the state names first.

### L1. `withoutImages` ignores `imageText`
`src/lib/site/shop/product-description.ts:28-31` strips only `type === "image"`. With `allowImages=false` an `imageText` node survives and `isDocEmpty` counts it as non-empty; `ProductDescription` then renders the "Imagem indisponível" placeholder. Not reachable from the product editor today (`imageText` prop defaults false), so latent. Fix: filter both `image` and `imageText` (or unwrap imageText children).

### L2. Media delete race (block save vs `begin_delete_media_asset`)
`site_content_block_save` checks `media_versions` existence without locking; `begin_delete_media_asset` locks only the asset row. A concurrent save can reference a version whose asset has just moved to `deleting`, leaving a dangling `versionId` in jsonb (no FK). Narrow window. Fix (new migration): in save, `select ... from media_versions mv join media_assets a ... where a.status = 'active' for share`.

### L3. Perf of the media-in-use guard
`begin_delete_media_asset` (1400) runs `site_block_version_ids` for every block per version (jsonb path `$.**`). Fine at current size; revisit if blocks grow past a few hundred.

### L4. `search_path` without `pg_temp`
1200 functions use `set search_path = public` (security definer). Same as older migrations, so consistent, but 1500/1600/1700 use `public, pg_temp`. Optional hardening via new migration.

### L5. Late-payment email edge cases
- `shop_late_payment_email` does not recheck state at send time (the job handler `isSendable` returns true for `LatePaymentDecision`). Acceptable: the email states a decision already taken.
- The refund trigger fires on any `payment_refunds` insert for an order that has a `late_payment` exception, so an unrelated later refund on an accepted late payment would send "refund requested". Dedupe key `late_payment:<order>:<decision>` caps it at one per decision. Fix if wanted: only fire when the order is in the review/refund-pending state.
- Guests are included (correct for late payments; the reminder excludes guests via `account_id is null`).
- Positive: payload carries no PII beyond `to`; the handler scrubs after send, on not-sendable, and on suppression; `orders_checkout_id_uniq` guarantees one reminder per order; the confirmation email excludes late payments and is enqueued only from settle (`shop_email_order_confirmation`).

### L6. Favorite count: snapshot is per isolate
`favorite-count.ts` keys the memory cache by hour bucket, but each Worker isolate fills it on its first request in the bucket, so the value is not a true hour-start snapshot (differencing is weakened slightly, still bounded by the 10 threshold). The CDN header is aligned to the hour. Optional: round displayed value to buckets (10+, 20+, 50+) as the audit suggested. All must-fix items verified: SQL-only threshold, service_role-only grant, `product_id` index, separate GET fn with public cache headers and no cookies, rate limit on miss with no error detail, no invalidation, named constants, tests in `favorite-count.test.ts` and `supabase/tests/L117.sql`.

## Checked and fine (A)
- RLS on both tables (select with `has_action('site.view')`, no write grants); writes only through security definer RPCs guarded by `has_action('site.catalog')`; optimistic `version` lock with `for update`; composite FK `(block_id, kind)` with `on delete restrict`; delete blocked while linked.
- Snapshot format 7 carries only linked blocks and lists every media version under `images`.
- Rendering: `richDocSchema` (discriminated union) rejects unknown nodes (doc falls back to empty); `imageText` children restricted; `src` is always overwritten from the published media map and dropped when missing; links go through `descriptionLinkResolver` with `SAFE_HREF` (https or single-slash path); alt goes through React attributes. No XSS or unsafe URL path found.
- Price and variant output unchanged: `showcase-join.ts` only adds `contentBlocks`; `variant-picker.tsx` only adds an optional dialog.
