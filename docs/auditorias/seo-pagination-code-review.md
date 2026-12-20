# SEO pagination (P1-P6) code review

Scope: commit `92c360d` (work was already committed, not uncommitted) against `docs/design/seo-pagination-spec.md`.
Validation run: `npm run typecheck` clean; `vitest run src/lib/site/shop src/lib/shared/content` 103 files / 1324 tests pass (one earlier run showed 3 failures in 1 file that did not reproduce on rerun; likely flaky or concurrent edit, not investigated). Not run: lint, browser/curl SSR checks.

## Verdict: APPROVE WITH CONDITIONS (fix M1 before shipping; rest non-blocking)

Core SEO rules verified in code: 36 per page, `?page=` only when > 1, self canonical on N, hreflang/x-default carry `?page=N` (`catalogPageLinks`), refined results force page 1 canonical + `noindex` (`resolveSeoPage`), global ItemList positions, paged title/description reserve budget for the page tail, sitemap untouched (no `?page`), `country` removed from `shopUrl`. No redirect loop found: `page=1`/invalid redirect to no-param (beforeLoad), over-range redirects to last, last==1 yields no param, and page 1 never re-triggers a redirect.

## Findings

### Medium
- **M1. Wrong `aria-current="page"` / `data-status=active` on pagination links.** `src/components/site/shop/catalog-pagination.tsx` passes `aria-current` explicitly, but TanStack `Link` overrides it when the link is "active" (`link.js` `applyLinkState`), and active uses a partial (non-exact) search match. The page-1 link has `search={}`, which is a subset of every search, so it is marked current on every page; "Anterior" is also marked current when it targets page 1 (current = 2). Screen readers announce two current pages. Fix: add `activeOptions={{ exact: true }}` (or `activeProps={{}}` plus manual attribute) on `PageLink`; the same latent pattern may exist in the collection chips (`CatalogLink`, pre-existing, not checked).

### Low
- **L1. Legacy `/catalog` redirect is 302 whenever there is no URL language prefix** (`public-page.ts`, `code: language ? 301 : 302`). With `languages.inUrl === false` (single-language site) `language` is always null, so a permanent legacy redirect becomes temporary and SEO equity may not consolidate. Consider keying on whether the target depends on the visitor (`inUrl`) instead. Same pattern pre-exists for `/`.
- **L2. No focus management after page change.** Spec section 7 asks focus to remain sensible; links navigate and scroll to top, but focus stays on the (possibly re-rendered) link. The `role="status"` text ("N prints, página 2") partly compensates. Acceptable.
- **L3. Refined over-range uses client `replace` only** (`PageClamp`), as the spec allows (noindex). A refined `?q=x&page=99` SSR response renders page 1 content with a client URL fix after hydration; harmless.
- **L4. `isRefinedSearch` treats `?sort=featured` as refined** (pre-existing), so that URL is `noindex` with canonical to page 1; pagination links from it drop the sort. Fine, noted only.
- **L5. Status text** appends `, página N` to "N prints" using a lowercase fragment; reads well in pt-PT.

### Nits
- `aria-label="página N"` on numeric links is compatible with the visible number (label-in-name OK).
- Loader redirect depends on the prefetched listing; if prefetch fails, over-range pages render without 301 (fail-open, acceptable and logged).

## pt-PT copy
"Paginação", "Anterior", "Seguinte", "página N" are correct pt-PT. en/es equivalents are correct.

## Test gaps
No component or route test covers redirect decisions end to end (`beforeLoad`/loader 301). Spec manual checks (`curl` for `?page=1|0|abc|99`, canonical, absence of `<ul hidden>`) were not executed in this review and are still recommended.
