# S7 customer invoices: security / privacy / integrity review

Scope: working tree, read-only. Nothing executed against a database; no tests run.

## Verdict

No blocking findings. S7 may merge while the setting stays OFF. Enabling is blocked by the business conditions below, not by code.

## Findings (ranked)

1. Medium, non-blocking. Signed link has no forced download or filename. `signSupportUrl` calls `signUrls([path], seconds)` with no `downloadName` (`src/lib/site/shop/support/support-storage.ts:24`). R2 then serves the object inline with the stored content-type; `dispositionOf` (`src/lib/shared/storage/r2-storage.ts:46`) only applies when a name is passed. Mime is constrained to `application/pdf` in SQL (`20270202002100_customer_invoices.sql:55,100`), and the object is on the R2 origin, not the site origin, so there is no XSS via filename. Residual risk: if the stored object's real content-type differs from its declared mime. Recommend passing a fixed name, e.g. `documento.pdf`, so `attachment` is forced and the filename is not attacker-controlled.
2. Low. No client-side URL check. `window.location.assign(result.url)` (`src/components/site/shop/account/order-invoices.tsx:39`) takes the URL from our own same-origin server function response, which is zod-typed only as `string`. Risk is limited to a compromised server or response; add an `https:` check plus a host allowlist (R2 endpoint or Supabase storage host) as defence in depth. Also validate `url` with `z.string().url()` in the outcome.
3. Low. Supabase storage mode relies on the `media` bucket being private (`support-storage.server.ts:69`). The fail-closed check "R2 bucket differs from `R2_PUBLIC_BUCKET`" exists only in R2 mode (`:30`). I did not find a migration that makes `media` public, but I did not verify its bucket config. If R2 is not configured, the app signs against Supabase `media`. Confirm the bucket is private before enabling. Signing also uses the support helper, whose bucket and R2 config must match where ERP invoice PDFs are uploaded (`mediaServerStorage`); the same env vars appear to be used, but this is not proven by a test.
4. Low. The list query runs on every order detail view even while OFF (`order-invoices.tsx:24`). It returns an empty list, so nothing leaks, but it is one extra RPC and rate-limit unit per view (240 per hour per IP). Acceptable.
5. Info. Rate limits are per IP hash only (`account-invoices.ts:22-23`), with no per-account key. The enumeration risk is nil (see below), so this is fine.

## Checks confirmed (evidence)

- Setting first, missing row means OFF. `coalesce((select ... from shop_settings limit 1), false)` is evaluated in the declare block, and the first statement returns empty or `not_found` when it is false (`20270202002100_customer_invoices.sql:14,21,64,71`). `shop_settings` is a singleton with a seeded row (`20270102000100_shop_tables.sql:22,38`); the column defaults to false (`20270202001900:6`).
- Owner check is identical to `customer_order_get` (`20270202000500:92-98` against `:31-37` and `:81-87` here): verified `email_norm`, `lower(c.customer_email)`, order number with a length check. A foreign and an unknown order both return the same empty list (list) or `not_found` (document).
- Only non-voided registry rows (`voided_at is null`) joined to an attachment of the same order that is `active`, `source = 'team'` and `application/pdf` (`:50-55`, `:94-100`). Credit notes are labelled via `kind` in the UI (`order-invoices.tsx:59-60`).
- Output leaks nothing internal. The list returns only `id`, `kind`, `series`, `number` and `issuedAt`, and the zod schema is `.strict()` (`account-invoices-types.ts:32-40`). `path` leaves SQL only to the server and is never returned to the client; the client receives `{ok, url}` only (`account-invoices.ts:99`). No order id, attachment id, issuer ref or void reason appears in any output.
- The `id` is the registry uuid. The document function re-checks the session, the owner of the order number, and `i.order_id = v_order`, so a guessed uuid of another customer's document returns `not_found`. The uuid cannot be used to enumerate.
- Signing TTL is 300 s (`account-invoices-types.ts:4`). Sign failure returns the generic `{ok:false}`.
- Hardening: `markNoStore()`, same-origin check (`ipHashOf`), session cookie token, hashed IP, and zod validators on both server functions (`account-invoices.functions.ts:37-53`). Logs carry fixed reason codes only, with no PII. Both SQL functions revoke from public, anon and authenticated, and grant service_role only (`:107-110`).
- ServiceRpc entries exist (`src/lib/shared/supabase/service.server.ts:103-104`).
- Copy (pt-PT, en, es) uses "Documento" / "Nota de crédito" / "Credit note" with no tax wording and no legal-invoice claim (`shop-texts.ts:926-935,1768-1777,2603-2612`), consistent with plan Q4. The section is detail-only (`order-detail.tsx` hunk).

## Behaviour

- Cancelled orders keep their documents visible, because there is no status filter. This is correct for credit notes (S5 interaction): the cancelled order shows the invoice and the credit note, both labelled.
- After an account e-mail change, ownership follows `email_norm` against the checkout e-mail, as in `customer_order_get`. Orders placed with the old address disappear from view, the same as for orders.
- After account erase, the session is invalid and the functions return `none`, so the UI shows nothing.
- If a document is voided or its attachment is removed, it disappears from the list. A link already signed stays valid until its 300 s expiry.

## Enablement conditions

1. The accountant confirms which document the buyer receives and its legal status, and approves the labels (plan Q4).
2. An ERP switch UI exists for `customer_invoices_enabled` (S5 settings RPC supports it; no UI yet).
3. Fix findings 1 and 2, and confirm the bucket privacy and configuration for finding 3.
4. Run the S7 SQL on a non-production database and check foreign, unknown, voided and disabled cases (not executed here).
