# Code review: SEO WP-07, WP-09, WP-17

Scope: commit fbdeb26 plus working-tree changes (WP-08 edits in `seo.ts`, `seo.functions.ts`, `public-page.ts` ignored except for base-URL and x-default behaviour).

## Validation run
- `npm run typecheck`: pass.
- `npm run lint`: 2 prettier errors in `src/lib/site/shop/seo-text.ts` (lines 1, 24). This file belongs to the in-progress WP-08 work and is not part of WP-07/09/17.
- `vitest run src/lib/shared src/lib/site/shop src/lib/cms`: 148 files, 2395 tests, all pass.

## Findings

### High
None.

### Medium
1. **CMS preview and disabled field can disagree with the real base URL.** `src/routes/admin/_app/(cms)/site/seo.tsx:52` and `pages/$pageId.tsx:320` still feed `contacts.siteUrl` to the search preview (`seo-parts.tsx:40`). The contacts field is now disabled and labelled "somente referência", but its stored value can differ from `SITE_URL`, so the preview can show a host that is not the canonical one. Recommend a follow-up (expose the resolved base through a loader) or accept it and keep the label.

### Low
1. `src/routes/(site)/_store/$lang/product.$productId.tsx:64`: the fallback `minimalProductSeo(SITE_URL, ...)` uses the constant, not `getSiteBase()`. It only runs when the SEO server function fails, so it is acceptable (the client cannot read `SITE_URL`), but on a non-production host the canonical would point to `memoriaprint.pt`. It is the intended behaviour; consider documenting it.
2. `src/lib/shared/site-url.server.ts:6-9` duplicates `readProcessEnv` (`service.server.ts:298`) to avoid importing the service module. Acceptable, but two copies of the same trim logic exist.
3. `settings-contacts-form.tsx:84`: the field is `disabled` but `siteUrl` is still required by `httpsUrl` (`schemas.ts:71`). It still saves (value unchanged), but a stored invalid value could not be corrected from the UI. Minor.
4. `seo.tsx:76-80`: on the site-wide defaults form the message "será usado o título geral do site" (`SEO_WARNING_TEXTS.empty`) is misleading, since this form is the general default.
5. Hygiene: `site-url.ts` imports the `SITE_URL` constant from `contact.ts` as the default fallback; `public-page.ts` and `buildHead` also default `siteBase` to `SITE_URL`. A caller that forgets to pass the base silently gets the constant. Only `getPublicPage` calls it today and passes the base, so there is no bug.
6. `process.env` on Workers: no wrangler config exists in the repo. The Nitro-generated `.output/server/wrangler.json` has `compatibility_flags: ["nodejs_compat"]` and `compatibility_date` 2026-12-04, which populates `process.env` from vars/secrets (default since 2025-04-01). Other server code (`service.server.ts`, `public-storage.ts`, `start.ts`) reads env identically, so this is not a regression. The compat date is generated at build time and not pinned; the `SITE_URL` secret must be set in the Cloudflare dashboard. If it is missing the code falls back safely to `https://memoriaprint.pt`. No High finding.

## Checks by focus area

### WP-07 (single base URL)
- `resolveBaseUrl` returns `URL.origin`: this drops userinfo (`https://evil@x` gives `https://x`), path, query and fragment, lowercases the host, punycodes IDN, strips the default port. Non-http(s) schemes (`javascript:`, `data:`) give null. In production only `https:` is accepted; `http:` is accepted only when not production. Non-default ports are kept (correct). Invalid or missing values fall back to the constant. Tests in `site-url.test.ts` cover these cases.
- A malicious `SITE_URL` is an operator-controlled variable, so risk is low.
- Consistency: robots `Sitemap:` line, sitemap, JSON-LD (`seo.functions.ts` lines 180/201/291/323), `llms.txt`, `getSeoFilesPreview` and head canonical all use `getSiteBase()`. A grep finds no remaining URL building from `contacts.siteUrl`. Remaining uses are the preview, the form, schema and type.
- `buildSitemap(site, base)` and `buildRobots(base)` have required parameters, so a missed caller fails typecheck.

### WP-17 (x-default)
- `withXDefault` picks `en` if emitted, else the first emitted entry, so the target is always an emitted URL. Reciprocal links are unchanged. Pages, sitemap and catalog all use the same helper, so head and sitemap `xhtml:link` entries match (both list all active languages in the same order). Noindex pages are excluded from the sitemap, and noindex is per page across all languages, so no x-default points to a noindex URL.
- Products: `buildProductAlternates` emits only `pt` while `TRANSLATED_PRODUCT_CONTENT_READY` is false, so x-default stays pt (unchanged). When it flips to true, x-default becomes en as decided.
- Edge: if a site has `inUrl` true but `en` inactive, x-default falls back to the first active language, which is reasonable.

### WP-09 (CMS warnings)
- Warnings never block: they are `level: "warning"` in `checks.ts` and a banner in the UI. The `empty` kind is skipped in the publish dialog (already covered by the translation message), so there is no duplicate message.
- Counting uses trimmed length; limits are 60 and 155 and now come from the shared `seo-limits.ts` (WP-08 refactor). Duplicates are normalised (trim, collapse whitespace, lowercase), compared per language and per field, and empty text never counts as a duplicate. Only marked pages are compared.
- `SeoTab` compares against saved values of the other pages, not unsaved edits of this one, as intended (`seo` from the saved page).
- Banner uses the shared `AlertBanner` with a list; React keys are unique. No new Action was added. No comments and no stray English UI strings; texts are in constants.
- Tests (`seo-checks.test.ts`) cover length, duplicates, per-language and empty handling. They are meaningful.

### Hygiene
- No comments, ESLint boundaries respected (cms code imports from `shared`; `site-url.server.ts` is server only).

## Verdict
Approved with minor follow-ups. No blocking issues. Recommend fixing the Medium preview mismatch (or documenting it) and the Low items when convenient. Lint errors in `seo-text.ts` belong to WP-08 and must be fixed (`eslint --fix`) before that work lands.
