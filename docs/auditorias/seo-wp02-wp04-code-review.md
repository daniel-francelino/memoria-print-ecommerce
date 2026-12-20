# Code review: SEO WP-02 (product breadcrumb) and WP-04 (drop ?country= from links)

Scope: uncommitted diff in `src/lib/site/shop/{seo.ts,seo.functions.ts,seo.test.ts}` and `src/components/site/shop/{product-card,catalog-view,product-row-block}.tsx`.

Validation run: `npm run typecheck` pass; `npm run lint` pass (0 warnings); `npx vitest run src/lib/site/shop` 86 files / 1147 tests pass. No build run. `git diff --stat -- src` touches only the six files above; no checkout, payment or cart code changed.

## Verdict

Approve with minor changes. No High findings. Two Medium items to fix or consciously accept, three Low.

## Findings

### Medium

1. **Failure isolation is only partial** - `src/lib/site/shop/seo.functions.ts:113-123,156`. `productCollection` handles `!result.ok` but not a thrown error from `getShopListing` (for example `publishedSite()` or the Supabase read rejecting). A throw propagates out of `productSeo`. The route catch (`product.$productId.tsx:62-65`) then degrades the whole head to `minimalProductSeo`, so one failing breadcrumb lookup drops the Product JSON-LD, title and description. Fix: wrap the lookup in try/catch (log with `logError`, return `undefined`) so the breadcrumb is only the 3-level fallback. Same risk applies to `readReviewAggregate` (pre-existing, out of scope).
2. **First paint can show the default market for returning visitors** - `use-selected-market.ts:13`, `market-store.ts:31`, route `product.$productId.tsx:130-141`. SSR snapshot is `null`, so HTML and first hydration render use the default market (price, currency, shipping). After hydration `useSyncExternalStore` returns the stored country, `marketId` changes, `shopProductQuery` for the new market is pending, and `ShopLoading` replaces the product. Consequences: (a) a visitor with a stored non-default market briefly sees the wrong currency before the skeleton; (b) layout shift. Add-to-bag is safe: `add` closes over the current `marketId` prop, which after hydration is the selected market, and the button is not interactive in the SSR HTML; the server also recomputes the cart. Not misleading enough to block, but it is the behaviour change WP-04 warned about. Mitigation options: accept for v1 and record it, or hide price until the market is resolved on the client. No test covers a visitor with a stored market (WP-04 asked for one).

### Low

3. **Dead field** - `src/components/site/shop/use-open-listing.ts:10,49`. `OpenListing.country` has no consumer after this change (`open.country` no longer referenced anywhere). Remove the field and its assignment. The card/results props were removed correctly.
4. **Collection name/slug are not localised** - `seo.functions.ts:122`. `collection.name` comes from the listing (single language) and is used for `/en` and `/es` breadcrumbs. This matches the existing collection page breadcrumb (`seo.functions.ts:225-230`), so it is consistent, not a regression. URL still equals the canonical collection path.
5. **Missing tests for the new server path** - `seo.test.ts` covers only the builder (4-level trail, no-collection trail). Nothing covers `productCollection` (no listing hit, `ok:false`, collection id not in `collections`) or the array serialisation. The builder test for `en` uses `shopUrl`, but there is no pt/es URL assertion for the product level.

## Checks answered

**WP-02**
- URLs: the product item uses `shopUrl(base, {language, productSlug: slug})` with the same `slug` as `canonical` (`seo.functions.ts:133`), so it is identical by construction; home and collections items use `language` too. Test asserts `en`; pt/es follow the same code path.
- Middle level omitted when no collection: yes (`collection` undefined gives 3 items), tested.
- Labels: `shopTexts[language].nav.home/collections`; collection and product names come from data. Nothing invented.
- Collection resolution: a listing item carries a single nullable `collectionId` (`catalog-types.ts:219`), so "several collections" cannot occur; first matching item is correct. None gives `undefined`.
- Extra call cost: `getShopListing` is served from `readThrough` cache (`catalog.functions.ts:57-69`, key per market, TTL cache) plus the cached published site, so a warm hit is in-memory. A cold miss costs one open-catalog read and counts against the per-IP `catalog:read` limit; if rate-limited it returns `tooMany`, which yields `catalog=null` and an empty listing, so the breadcrumb silently falls back to 3 levels (acceptable). It is awaited sequentially after `readReviewAggregate`; could be parallelised, minor.
- JSON-LD array: `serializeJsonLd(documents)` is already used for the collection page (`seo.functions.ts:247`), so the array form is consistent with other pages and valid for a single script tag.
- Injection: `serializeJsonLd` (`seo.ts:412-418`) escapes `<`, `>`, `&`, U+2028/2029 after `JSON.stringify`, so `</script>` in a product or collection name cannot break out. Not changed by this diff.
- `productDocument` null gives `jsonLd: null` (breadcrumb dropped too); acceptable.

**WP-04**
- No `search={{country}}` remains on any product link (`product-card.tsx` three links). Grep over `src` finds no `?country=` emission except `shopUrl`'s catalog `country` option (tests only; not used for product links).
- Props `country` removed from `ProductCard`, `CardOf`, `CatalogResults`, and call sites; only `OpenListing.country` remains (finding 3).
- Route still honours `?country=`: `validateSearch`, `loaderDeps`, SEO/prefetch and the market pick (`product.$productId.tsx:37-39,55-67,133-140`) are untouched; with no param it falls back to the stored market, and SSR/SEO uses the default market. The 301 redirect keeps `location.searchStr`, so old URLs survive.
- Canonical is param-free (`shopUrl` with `productSlug` only).

**SEO side**
- Removing the param removes the main source of internal duplicate variants and makes SSR output deterministic (default market) for crawlers. Old external `?country=XX` URLs still resolve and carry a param-free canonical, so they consolidate. Residual: JSON-LD price/currency now always reflects the default market unless `?country=` is present; correct for a canonical page.
- No new crawl issue found.

**Hygiene**
- No comments added, English identifiers, no new loose strings (breadcrumb labels via `shopTexts`), imports respect boundaries (lint clean).
