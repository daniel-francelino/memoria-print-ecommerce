# Refactor: catalog page (`/pt/catalog`) becomes the store catalog

Audience: owner, then `developer` and `design-review` · Status: proposta · Plan only, no code touched.
Related: `ecommerce-flow-refactor.md` (Card, Collection page), `ecommerce-homepage.md`.

Decisions not reopened: whole site is the store; a market is always open; unserved destinations only at checkout; WhatsApp is support only; copy pt-PT/en/es, evoke/connect/invite; no invented facts; client prices are display only; no new `Action.*` on public pages. Schema changes are marked **[SCHEMA]** (need approval).

## 1. Current state (evidence)

Two catalogs exist side by side.

| Surface | What it is | Evidence |
|---|---|---|
| `/pt/catalog` (CMS page, `catalogHeader` + `catalogCustom`) | Showcase. Reads `showcaseCollections(site)` (CMS data), not the shop. Search + collection chips in client state (`useState`), one `<h2>` section per collection, `VirtualizedPrintGrid` of `PrintCard`, each with WhatsApp CTA `tc.printCta` + `wa.me` link. "Ver na loja" only if `offer.productIds` has the print. No price, no variants, no bag. | `render/blocks.tsx:68-155` (WhatsApp `:135-137`, shop link `:138-145`, hardcoded `SHOP_PRINT_LABEL` `:53`), `catalog/catalog-filters.tsx:13-67`, `catalog/virtualized-print-grid.tsx:16-96` |
| `/pt/colecao` (route `collection.index`) | Real shop catalog: server paged (24), `ProductCard`, sort by price **on the current page only**, prev/next links, `MarketSelector`. `country` param, market chosen by the visitor. | `_store/$lang/collection.index.tsx:32-53,87-181,183-244`; `catalog-types.ts:4` |
| `/pt/colecao/<slug>` | `useOpenListing` (client query; first market `markets[0]`), filters items by `collectionId`, sort in `useState` (not in URL), `ProductCard` grid. `head` is only a `<title>`: no description, canonical, hreflang, JSON-LD. Shows "back" link, market-not-open error. | `collection.$slug.tsx:28-34,36-93,95-111`, `use-open-listing.ts:15-35` |
| Card | `ProductCard`: 4:5 image link, overlay quick-add (single variant) or "Escolher opções" link, serif name, "A partir de" price, "N formatos", live status. No old/struck price, no unavailable state (cards without `buyable` are dropped by `catalogItemOf`). | `product-card.tsx:79-149`, `listing-card.ts:4-13` |
| Data | `shopListingQuery` returns collections (slug, name, description, cover) and items (title/text per language, image, featured, sortOrder, `buyable{fromPriceCents,variantCount}` or null, `showcasePriceCents`). Request filters: `collectionId`, `productIds`, `featuredOnly`; **no search, sort, price or paging**. | `catalog-types.ts:106-150`, `catalog-queries.ts:88-96` |
| SEO | CMS page head via `publicRouteHead`; no loader prefetch, no JSON-LD on `$.tsx`. Only the home has prefetch and ItemList (`index.tsx:12-31`, `seo.functions.ts:153-166`). `buildItemListJsonLd` and `buildProductJsonLd` exist. Collection pages are not in the shop sitemap logic (products only). | `$.tsx:7-12`, `seo.ts:124-189`, `seo.functions.ts:116-151` |
| Paths | `collectionIndexPath`, `collectionPath`, `productPath` exist; segments translated (`colecao`/`collection`/`coleccion`, `print`). Legacy `/catalog` redirects to the CMS catalog page. | `store-paths.ts:27-47`, `public-page.ts:195-201` |
| Gates | None on these public screens. | |

## 2. Problems (ranked)

Broken = fails owner direction or a guardrail; preference = polish.

1. **Blocker: `/catalog` sells through WhatsApp.** Per-print "Quero este print" opens `wa.me` (`blocks.tsx:135-137`); contradicts "WhatsApp is support only" and offers no price, format or bag.
2. **Blocker: two competing catalogs** (`/catalog` showcase vs `/colecao` shop) with different cards, filters and URLs. The visitor can reach a buyable product only through a secondary "Ver na loja" link (`:138-145`).
3. **High: filtering state is not in the URL.** `query` and `selectedSlug` are `useState` (`:74-75`): no shareable/back-button state, collections not crawlable (chips are `<button>`, `catalog-filters.tsx:46-62`; headings anchored `#slug`).
4. **High: sort is wrong or missing.** `/colecao` sorts only the loaded page (labelled "ordenado na página", `collection.index.tsx:126`), so price order across pages is false; `/colecao/<slug>` keeps sort in state. No availability filter, no price filter.
5. **High: SEO gaps.** CMS catalog page has no ItemList or per-product links in server HTML (client-only `useOpenListing`/`useState`, no prefetch on `$.tsx`); collection route has no canonical, hreflang, description, JSON-LD (`collection.$slug.tsx:32`). Search in client only.
6. **High: states.** Skeleton is the generic `ShopLoading` (wrong shape, CLS); no "unavailable" card (dropped silently); search "no results" has no clear/reset; no error retry on listing (`collection.$slug.tsx:43` shows catalog error with no retry).
7. **Medium: a11y.** Chips have no `aria-pressed`/group label, 44 px target not guaranteed (`py-2`, `catalog-filters.tsx:6`); search input `focus:outline-none` with only a border colour change (`:41`); results count is not announced on filter change; `FadeIn`/`PrintCard` rotation (`sm:-rotate-1`) unneeded on a store grid; virtualized rows (`estimateSize` 460) hide cards from keyboard/AT and find-in-page.
8. **Medium: `SHOP_PRINT_LABEL = "Ver na loja"` hardcoded pt** (`blocks.tsx:53`), violates trilingual/constants rule.
9. **Preference:** `catalogCustom` invite block (custom request) still on the page; collection `market` is `markets[0]` implicitly (Open question 3).

## 3. Target

### 3.1 Relation between `/catalog` and collection pages (recommendation)

One catalog, one card. **`/pt/catalog` becomes "Todos os prints"**: the full, filterable listing. Collection pages (`/pt/colecao/<slug>`) are the same component pre-filtered, with their own H1, description, cover and indexable URL. The collection filter on `/catalog` is a set of **real links** to the collection pages (not state). `/pt/colecao` (index) becomes the collections overview (reuse `collectionGrid` look), not a second catalog; today's paged `/colecao` product list is retired in favour of `/catalog` (redirect via `site.redirects`/route `beforeLoad`; nothing published, so no legacy risk). The `catalogHeader` block stays the CMS entry point (editable heading/eyebrow/text, `blocks.ts:550`) but renders the store catalog. WhatsApp CTA removed from cards; a single support link may stay in the page footer area.

### 3.2 Layout (mobile-first)

- **Header region:** eyebrow (Caveat, sparing), H1 (one per page), short intro (CMS texts). Results count `role="status"`.
- **Toolbar (sticky under header on mobile only if it does not cover content; else static):**
  - 360/390: row with search (full width), then two 44 px buttons "Filtros (n)" and "Ordenar". Filters open a bottom `Sheet`/`Dialog` (reuse Radix from `shared/ui`) with: collection (radio list), availability (checkbox "Disponíveis"), price range (two numeric fields or 3-4 preset bands, see Q4), format if data exists (Q5). Footer: "Ver N prints" + "Limpar". Applied filters shown as removable chips with visible text and an x icon (not colour only).
  - 768: search + sort inline, filters as horizontal chips of collections (real links) + "Mais filtros" sheet.
  - 1280: left column 240 px filter panel (collections, availability, price) + grid; sort and count above grid.
- **Grid:** `ul` of `ProductCard`: 2 columns at 360/390 (gap-x-4), 3 at 768, 4 at 1280 (3 when the filter column is present at 1024-1279). Plain flow (no virtualization; 24 per page keeps DOM small).
- **Card (reuse `ProductCard`, extend):** image 4:5 with explicit width/height (CLS), serif name, "A partir de X €" (display only), "N formatos", overlay quick-add (single variant) or "Escolher opções" (multi-variant). Add: **unavailable state** ("Indisponível" text + icon, quick-add replaced by link to the product, no colour-only signal); optional struck old price only when data exists (`showcasePriceCents` is a showcase price, not a verified old price: do not use it as one, Q6). Whole title and image link to the product page.
- **Pagination:** server pages of 24 with real `<a href="?page=2">` links ("Anterior/Seguinte" + "Página 2 de 5") as the baseline, enhanced by a "Mostrar mais" button that appends the next page (keeps focus on the first new card, announces "N novos prints"). Keep `page` in the URL; `rel=prev/next` not needed (Google ignores) but links stay crawlable. Do not use infinite scroll (footer reachability, a11y).
- **URL as source of truth** (TanStack `validateSearch`, zod, `replace: true` for typing): `?q=`, `?sort=` (`featured` default, `price_asc`, `price_desc`, `newest` only if data exists, Q5), `?available=1`, `?min=&max=` (cents or whole currency units), `?page=`. Collection = path segment, not a param. Search debounced 300 ms, `q` max `CATALOG_SEARCH_MAX` (80). Changing any filter resets `page`. Params validated and clamped (existing pattern, `collection.index.tsx:59-65`).
- **States:**
  - Loading: `CatalogSkeleton` with the same grid and 4:5 blocks (reuse `StorefrontSkeleton` shape if it fits); `motion-reduce:animate-none`; filters toolbar present and disabled-looking but not shifting.
  - Empty (no products at all): short brand message + link to home; never "em breve"/closed-market copy.
  - Empty by filter: "Nenhum print encontrado" + active filter chips + "Limpar filtros" button + suggestion links to collections.
  - Error: `ShopError` with retry (refetch), toolbar kept.
  - Item unavailable: see card.
  - Add feedback: existing `role="status"` per card plus bag pulse and header drawer count (already in `ProductCard`).
- **Price/availability filtering must be server-side** (otherwise page counts and sort lie across pages).

### 3.3 SEO

- Server-rendered HTML: catalog loader prefetches the listing (extend `prefetchStorefrontBlocks` pattern to the catalog/collection routes and `$.tsx` when the page has `catalogHeader`) so product `<a href>` (name + price) are in the first HTML, not client-only.
- H1 unique per URL: "Todos os prints" (CMS heading) on `/catalog`; collection name on collection pages. Single H1; cards use `h2`/`h3` consistently (card currently uses `h2`, `product-card.tsx:120`; under an H1 page this is right; inside a block under another H2 it should be `h3`: make heading level a prop).
- `ItemList` JSON-LD on the current page of results (positions with absolute product URLs; reuse `buildItemListJsonLd`, `seo.ts:177`); `Product`/`Offer` JSON-LD stays on product pages (`buildProductJsonLd`). Do not put `Offer` prices in the ItemList (price is display-only on listings; avoids a second authoritative source).
- Canonical: filter/sort/search URLs canonicalise to the clean page (`/pt/catalog`, with `?page=N` self-canonical for N>1); `noindex,follow` for `q`, `available`, `min/max` combinations (existing `ROBOTS_NOINDEX_FOLLOW`). Collection pages are indexable with own canonical, description (collection description), cover as `og:image`. hreflang across pt/en/es using translated segments (`collectionPath`, `buildHreflangLinks`). Add collection URLs to the sitemap (**gap today**, `seo.functions.ts:116-151` lists products only).
- Breadcrumb `BreadcrumbList` JSON-LD: Home > Prints > Coleção.

### 3.4 Accessibility (WCAG 2.1 AA)

- Filters in a `form` with `fieldset/legend` per group; chips are links (collections) or toggle buttons with `aria-pressed`; sheet is a modal dialog with focus trap, Esc, focus return.
- 44 px targets; visible `focus-visible` ring on search (replace `focus:outline-none` + border-only, `catalog-filters.tsx:41`); contrast >= 4.5:1 (`tinta-suave` on `areia-clara` to measure; `text-areia` on `bg-terracota` for active chip to measure).
- Sort control: native `select` labelled (existing `shopControlClass`) is acceptable and 44 px.
- Result count `role="status"` updated after filter change; focus stays on the control that changed.
- Keyboard: grid is a plain list; no virtualization; "Mostrar mais" moves focus to the first new card.
- `prefers-reduced-motion`: drop `FadeIn` stagger and card rotation on this page.
- 360 px: no horizontal scroll; chip row wraps or scrolls with visible affordance only if it also exposes all options in the sheet.

### 3.5 Performance and CLS

- Cards with intrinsic `width/height` + `aspect-[4/5]` (already in `ProductImage`); LCP candidates (first row, up to 4 on desktop, 2 on mobile) `eager`/`fetchpriority=high`, rest `lazy`; `srcset`/`sizes` per breakpoint using the existing thumb URL (`ImageSource.Thumb`) for grid; check thumb is an optimized size.
- No windowed virtualizer (removes `useLayoutEffect` measuring and layout jumps from `estimateSize: 460`).
- Skeleton keeps grid height; toolbar reserved height; results update without unmounting the grid wrapper.
- One listing request per page/filter set; prefetch next page on "Mostrar mais" hover/idle (optional).

## 4. Reuse vs new

| Reuse | New / changed |
|---|---|
| `ProductCard`, `ProductImage`, `ShopEmpty/Error/Loading`, `shopControlClass`, `shopLinkClass`, `StorefrontSkeleton`, `use-shop-texts`, `collectionPath/productPath`, `buildItemListJsonLd`, `useOpenListing`, `Sheet`/`Dialog`, `formatMoney`, bag drawer/pulse | `CatalogToolbar` (search, sort, filter trigger, chips), `CatalogFilterSheet`, `CatalogResults` (grid + pagination + states) shared by `/catalog` and `/colecao/<slug>`, `catalogSearch` zod schema, `CatalogSkeleton`, card `unavailable` variant + `headingLevel` prop, texts in `shop-content` per pt/en/es (Filtros, Ordenar, Limpar, Mostrar mais, Disponíveis, Indisponível...), server read with search/sort/price/availability/paging |
| Remove after migration | `CatalogFilters`, `VirtualizedPrintGrid`, `SHOP_PRINT_LABEL`, WhatsApp-per-print wiring in `CatalogBlock`, `PrintCard` use on this page, paged `/colecao` list |

## 5. Preserved behavior

`addToCart` and cart mutations, market resolution, `ProductCard` quick-add contract, server price authority (listing prices display only), `noindex` on transactional routes, `CATALOG_MAX_LIMIT`/`CATALOG_SEARCH_MAX`, route path helpers. No `Action.*` changes. The collection `slug` URLs stay valid.

## 6. Steps (ordered by risk, each PR-sized)

1. **Texts and constants** (pt/en/es for toolbar, states, "Ver na loja" removal). Files: shop texts, `blocks.tsx`. Risk low. Accept: no hardcoded pt in catalog; texts typecheck for all languages.
2. **Shared results component + card unavailable variant + skeleton** with data the route already has. Risk low. Accept: grid 2/3/4 cols; no CLS at 360/390/768/1280; unavailable card shows text + icon and disabled add.
3. **URL-driven toolbar (search, sort, collection links, `page`) client-side over the already loaded listing** as an interim (listing is capped at `LISTING_MAX_PRODUCTS` 60, `catalog-types.ts:106`); `validateSearch` for `q`, `sort`, `page`. Risk low-medium. Accept: back button restores state; shareable URLs; state announced. Sort is only truthful while all items are loaded; replaced by step 6.
4. **Swap `CatalogBlock` to the store catalog** (reuse `useOpenListing`, `ProductCard`), drop WhatsApp CTA and virtualization; collections as real links to collection pages; keep `catalogCustom` out of this page until the owner decides (Q7). Risk medium (page content change). Accept: no `wa.me` link on cards; every card has price, formats, add or choose-options; keyboard and 44 px pass.
5. **Collection page upgrade:** same `CatalogResults`, sort/filters in URL, retry on error, description/cover. Risk low-medium. Accept: parity with `/catalog`; sort persisted in URL.
6. **Server-side search/sort/price/availability/paging read** (new read function or new fields on `listingRequestSchema` + SQL/RPC; read-only). Risk medium **[SCHEMA if an RPC/index is needed; contract change needs approval]**. Accept: sorted across pages, counts correct, search max 80, parametrised (no injection), unpublished listings never leak.
7. **Filter sheet + chips + availability/price filters** on top of step 6. Risk medium. Accept: modal a11y, "Ver N prints" count matches results.
8. **SEO:** loader prefetch on catalog and collection routes, ItemList + BreadcrumbList JSON-LD, canonical/hreflang/description on collection pages, `noindex` for filtered combinations, collection URLs in sitemap. Risk medium. Accept: product `<a>` and H1 in `curl` HTML (no JS); structured data valid in Rich Results test; hreflang reciprocal. Needs `seo-specialist` review.
9. **Retire paged `/colecao` product list**, turn it into collections overview or redirect to `/catalog`. Risk medium. Accept: no dead links from header/footer/home blocks (`viewAllHref`).

Order: 1-2 first; 3 then 4; 5 parallel with 4; 6 before 7; 8 after 4/5; 9 last.

## 7. Verification

- design-review on `http://localhost:8081/pt/catalog`, `/pt/colecao/<slug>`, `/en/...`, `/es/...` at 360, 390, 768, 1280: horizontal overflow, 44 px targets, focus order, sheet focus trap, reduced motion, contrast, CLS (no jump on filter or skeleton swap), keyboard-only add to bag, empty/error/unavailable/no-results states, back-button restore.
- View-source test for server HTML links and JSON-LD.
- Static: `npm run typecheck`, `npm run lint`, `npm run format:check`; `npm run check:consistency` if SQL changes. Unit tests for pure helpers (search schema parsing/clamping, sort, price band, ItemList builder, `catalogItemOf` unavailable). No claim of "tests passed" beyond what runs.

## 8. Open questions (owner)

1. Confirm: `/catalog` = all prints, collections = filtered indexable pages, `/colecao` = overview (or redirect). Naming: "Prints", "Todos os prints" or "Coleções" as H1?
2. Retire the per-print WhatsApp CTA on the catalog entirely (assumed yes); where does the support link live?
3. Which market does the catalog show when several are open today (`markets[0]` implicit, `use-open-listing.ts:19`)? Show a market selector or infer from visitor location? (Unserved destinations only at checkout, so assume no selector.)
4. Price filter: free range or fixed bands? Any currency rules for multiple markets?
5. Which data exists for extra filters/sort (format/size, orientation, "novos")? Without a creation date or format attribute, only collection, price and availability are offered. Adding them is **[SCHEMA]**.
6. Old/struck price: is there a real previous price source? If not, do not show it.
7. `catalogCustom` (custom request invite) and "personalizado" wording on this page: remove for now since custom orders are a later phase?
8. Page size 24 and "Mostrar mais" plus numbered links acceptable?
9. Do collections need a slug per language (today a single slug, translated only for the section segment)? **[SCHEMA]**
10. Unavailable products: show in the grid as unavailable, or hide until restocked? (Today they are dropped silently.)
