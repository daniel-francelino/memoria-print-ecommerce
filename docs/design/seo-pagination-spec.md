# SEO spec: crawlable pagination with `?page=` (catalogue and collections)

Status: proposal. Implementation waits for WP-14 (`seo.ts`, `seo.functions.ts` are being edited).
Owner decision: crawlable `?page=N` pagination. Not "show all", not hidden links.

## 1. Evidence (repo, read-only)

- `src/lib/site/shop/catalog-types.ts:7` `CATALOG_DEFAULT_LIMIT = 24`.
- `src/lib/site/shop/catalog-search.ts:11,110-117`: first-batch helpers (`batchEntries`, `remainingEntries`, `hasMoreEntries`). Schema at `:30-34` has no `page`; zod strips unknown keys, so `page` would be dropped today.
- `src/components/site/shop/catalog-view.tsx:34` `FIRST_BATCH = 1`; `:170-188` interim `HiddenEntryLinks` (to be removed); `:190-261` `CatalogResults` (IntersectionObserver + "Mostrar mais"). Only the first batch is in SSR.
- `src/lib/site/shop/seo.functions.ts:63,221`: `getCatalogSeo` builds JSON-LD from `batchEntries(..., FIRST_BATCH)`. `:207-209` canonical and alternates have no page. `:253` `noindex: refined`.
- `src/lib/site/shop/seo.ts:82-103` `shopUrl` already accepts `page` (emits `page` only when > 1) and `country` (to remove, D6). `:105-114` `buildCatalogAlternates(base, slug)` has no page. `:461-487` `buildShopHead` (noindex uses `ROBOTS_NOINDEX_FOLLOW`).
- `src/lib/shared/seo-limits.ts`: title 60, description 155, suffix `" | Memoria Print"`.
- Routes `src/routes/(site)/_store/$lang/collection.index.tsx` and `collection.$slug.tsx`: `loaderDeps` only `refined`; loader calls `prefetchOpenListing` (full market listing, so page slicing is in memory, no extra API call).
- Sitemap: collection URLs come from `seo.functions.ts:266-275` and `seo.ts:418`, page 1 only.
- `docs/design/ecommerce-catalog.md:52` already records a baseline: SSR links plus a "Mostrar mais" append. This spec replaces the append model (see section 6).
- Catalogue about 70 products, largest collection 26 (from the plan). Not re-checked against the database in this pass.

## 2. Page size

Decision: `CATALOG_PAGE_SIZE = 36` (new constant in `catalog-search.ts`, do not change `CATALOG_DEFAULT_LIMIT`, which is an API default).

Why:
- 26-item collection (Porto) fits on one page. With 24 it becomes 24 + 2, a thin page 2 with no value.
- Catalogue of 70: 36 + 34 (2 pages). With 24 it is 24 + 24 + 22 (3 pages).
- 36 is divisible by 2, 3 and 4, the grid column counts (mobile 2, md 3, lg 4): no ragged last row on full pages.
- 48 is the upper bound: more images in the first HTML response, slower LCP. Judgement, not measured.

## 3. URL form and validation

- Page 1: no param (`/pt/colecao`, `/pt/colecao/porto`). Page N > 1: `?page=N`.
- Parse `page` in `validateSearch` (zod): integer string or number. Anything else becomes "invalid".
- Invalid (non-numeric, `0`, negative, decimal, `page=1`): `301` to the same URL without `page`.
- Over range (N > last page for the current scope): `301` to the last page. Do not 404: catalogue changes would create 404s on shared links. Default; owner may choose 404.
- Range check uses the unrefined scope (collection or catalogue, no `q`/`sort`/`available`), so `loaderDeps` = `{ page, refined }`. Refined over-range is clamped client-side (`replace`), since refined pages are `noindex`.
- Any filter change (`q`, `sort`, `available`) drops `page` (update `buildCatalogSearch`).
- Redirects: confirm in the installed TanStack Router version that `redirect({ statusCode: 301 })` works in loaders on the Start server (not verified in this pass).

## 4. Canonical, hreflang, robots

- Page 1 canonical: no param (unchanged).
- Page N > 1: self-canonical with `?page=N`. Never canonical to page 1: that would tell Google to drop the items on later pages.
- Refined (`q`, `sort`, `available`): canonical stays the unrefined page 1 URL (as today), `noindex,follow`.
- Hreflang: each language alternate keeps the same `?page=N` (e.g. `/en/collection/porto?page=2`). Add `page` to `buildCatalogAlternates`. `x-default` follows the same rule (English, D8).
- Robots: pages 2+ are `index,follow`. No `noindex` on them.
- `rel=prev/next`: not emitted and not relied on. Crawlability comes from real `<a href>` links.

## 5. Titles and meta for page N > 1

- Title: `{name}, página {N} | Memoria Print`. Reserve the budget for `, página N` and the suffix before clamping the name (`clampAtWord`), so the page number is never cut. Max 60.
- Description: page-1 description with ` (página N)` appended after clamping the base text to `155 - length(suffix)`. Max 155.
- Page label per language: new keys in `shop-texts.ts` (pt, en, es). Use "página N" / "page N" / "página N".
- Page 1 keeps the current title and description, so no duplicate titles across pages.

## 6. Sitemap

Do not list `?page=` URLs. Reasons: they are deep, low-value variants of the page-1 URL; the sitemap should list canonical URLs only; pages 2+ are already discoverable from page 1 via links; adding them inflates the count (the plan tracks 94 URLs) without new unique content. Collections and catalogue stay as page 1 entries.

## 7. UI (progressive, simplest correct)

Chosen model: numbered pagination with real links, no append.

- SSR renders the current page's cards plus a `<nav aria-label=...>` with `<a href="?page=N">` links: "Anterior", numbered pages, "Seguinte". Plain links are the only mechanism; no JS is needed for crawlers or users.
- Client: TanStack `Link` with `search={{ ...search, page }}` (SPA navigation), scroll to the top of the results, no URL change beyond the param.
- Remove `CatalogResults` auto-load, the IntersectionObserver, "Mostrar mais", `HiddenEntryLinks` and the `FIRST_BATCH` logic. Remove the batch helpers in `catalog-search.ts` after the switch, and unused keys `catalog.showMore`/`showing` after a usage check.
- Why not append: an appended state has items 1..2N on the DOM while the URL says page 1. On reload or for a crawler the URL shows different content, which creates duplicate and conflicting states. Keeping "Mostrar mais" is possible only as an append of page N+1 without changing the URL. It is a larger change and gives no SEO benefit; owner may still choose it (decision D-P3).
- A11y: `nav` landmark with label; current page `aria-current="page"`; prev/next omitted at the ends (not disabled links); focus stays on the page after navigation; the result count (`role="status"`) announces the new page.
- Refined results: same pagination markup (noindex pages). They keep working for users.

## 8. JSON-LD

- `ItemList` and `CollectionPage` per page: `itemListElement` = cards on that page only.
- `position` is the global index (`(N-1)*36 + i + 1`), so ordering matches the grid.
- Breadcrumb unchanged. Refined pages still emit no JSON-LD (`catalogJsonLdDocuments`).

## 9. Search and filter interplay

- Search and sort state stays in the URL (`q`, `sort`, `available`) and is never a crawl path: those pages stay `noindex` and canonical to the unrefined page 1.
- No links to refined URLs from SSR (only the existing filter controls, which are client state).
- Changing a filter removes `page`. Country param (`country=PT`) is removed from generated links (D6) and from `shopUrl`.

## 10. Test plan

- Pure helper `src/lib/site/shop/catalog-pagination.ts` (new):
  - `pageCount(total, size)`; `pageSlice(entries, page, size)` (sizes 0, 1, 36, 37, 70, last page partial);
  - `parsePageParam(value)` returns `{ page }` or `invalid`;
  - `pageNumbers(current, last)` returns the link model (no ellipsis needed under 9 pages; define ellipsis rule);
  - `pageSearch(search, page)` omits `page` when 1 and drops it on filter change.
- Update `seo.test.ts` (`shopUrl` expectations with `country`), add `buildCatalogAlternates` with page, `buildShopHead` for pages 2+ (robots index, self canonical, title lengths).
- `seo-text.test.ts`: paged title keeps the page number and is <= 60; description <= 155.
- Test runner: CLAUDE.md says no automated suite yet, but `*.test.ts` files exist. Confirm runner (owner, D-P5) before relying on automated tests.
- Manual (no build run): `curl` SSR HTML for `/pt/colecao?page=2` shows cards, `<a href="?page=1">` links, self canonical, `robots` absent or `index`, no `<ul hidden>`. Check 301s for `?page=1`, `?page=0`, `?page=abc`, `?page=99`.
- Validation commands: `npm run typecheck`, `npm run lint` (`--max-warnings 0`), `npm run format:check`. No `check:consistency` (no SQL).

## 11. Work packages (implementation, after WP-14 lands)

| WP | Files | Acceptance |
|---|---|---|
| P1 Pure helper | new `src/lib/site/shop/catalog-pagination.ts` (+ test) | Helper tests green; no imports from components |
| P2 Schema and search | `src/lib/site/shop/catalog-search.ts` (add `page`, `buildCatalogSearch` drops it, remove batch helpers) | Filter change clears `page`; unknown and invalid `page` handled |
| P3 Config and text | `catalog-types.ts` (none), `catalog-search.ts` (`CATALOG_PAGE_SIZE`), `src/lib/site/shop/shop-texts.ts` (page labels and nav texts, pt/en/es) | All languages have keys; typecheck clean |
| P4 UI | `src/components/site/shop/catalog-view.tsx` (remove `CatalogResults` append, `HiddenEntryLinks`); new `src/components/site/shop/catalog-pagination.tsx` | No `<ul hidden>` in HTML; nav has aria-current; no IntersectionObserver |
| P5 Routes | `src/routes/(site)/_store/$lang/collection.index.tsx`, `collection.$slug.tsx` (`loaderDeps` page, 301 redirects, pass page to SEO) | `?page=1`, `?page=0`, `?page=99` return single 301s |
| P6 SEO | `src/lib/site/shop/seo.functions.ts` (`getCatalogSeo` takes page, slices JSON-LD, canonical, alternates), `seo.ts` (`shopUrl` drops `country`, `buildCatalogAlternates` takes page), `seo-text.ts` (paged title/description) | Canonical, hreflang, robots, title per section 4-5 |
| P7 Tests | `seo.test.ts`, `seo-text.test.ts`, new pagination test | Listed in section 10 |

Risks:
- Canonical mistake (page N canonical to page 1) would hide items from the index. Highest risk; covered by a curl check.
- Search state leaking into crawlable URLs.
- Redirect loops between clamp and page-1 rules (test `?page=1` and last-page rules together).
- Title overflow (page number cut by clamp). Reserve budget.
- Thin last page or larger HTML payload with 36 cards (LCP check on mobile).
- Conflict with WP-14 on `seo.ts` and `seo.functions.ts`: wait for merge.
- Porto collection slug (`recortes-do-porto`) stays until D3 changes; pagination paths must work for any slug.

Acceptance (overall):
- `curl` on `/pt/colecao?page=2` returns real item links and the nav links, with self canonical and index robots.
- Porto (26) has one page with no pagination nav; catalogue shows 36 + 34.
- Sitemap has no `?page=` entries.
- Invalid and over-range `page` values produce one 301 each.

## 12. Owner decisions (defaults in bold)

- D-P1 Page size: **36**; alternatives 24 (2-item tail for Porto) or 48.
- D-P2 Over-range `page`: **301 to last page**; alternative 404.
- D-P3 UI: **numbered links, no append**; alternative "Mostrar mais" appending page N+1 without URL change.
- D-P4 Pagination on refined (search/filter) results: **yes, same markup, noindex**; alternative none (client "Mostrar mais" only, no links).
- D-P5 Test runner: **confirm Vitest or equivalent before automated tests**; alternative manual checks only.
- D-P6 Page label copy in pt/en/es: **"página N" / "page N" / "página N"**; owner copy review.
