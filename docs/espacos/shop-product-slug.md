# Shop product slug URLs (per language)

Status: implemented (pt slugs live; en and es content pending). Sections 1 to 6 are the original design.

## 0. Shipped

- Slugs are automatic and immutable per locale; `shop_product_ref` resolves uuid, current, other-locale and superseded refs. History is never purged.
- Route: `product.$productId.tsx`. Refs not matching a uuid or `^[a-z0-9-]{1,80}$` return 404 before any RPC. A resolver failure is a 5xx, never a 404.
- 301 rule (`decideProductRef`): redirect whenever `ref !== canonical slug` (uuid, other-locale, superseded, uppercase, pt fallback under a locale without slug), query string kept. Serve only when the ref equals the slug. No loops.
- Flag `TRANSLATED_PRODUCT_CONTENT_READY` (`seo.ts`, `false`): while false, en and es product pages are `noindex,follow` with a self-referential canonical; hreflang lists only pt and x-default (pt); the sitemap and JSON-LD/ItemList urls use pt only. When true, hreflang and sitemap include locales that have their own slug.
- Sitemap skips products with `sellable = false` when the column exists; limit `SITEMAP_MAX_PRODUCTS` (5000) logs when it truncates.
- SEO fetch failure yields a minimal head (self canonical, index) instead of noindex; noindex only for confirmed unsellable or unavailable products.
- The loader passes the resolved id and slug to `getShopSeo` (no second resolver call). Public page slug map is cached per market (30 s, failures 5 s).

Remaining: en and es translated content and slugs, editable slugs, 410 for archived products.

## 1. Problem and goal

A public print opens at `/{lang}/print/{uuid}`. The uuid is unreadable, weak for SEO and not shareable. Goal: `/{lang}/print/{slug}` where the slug is generated from the product name in that language (pt, en, es), so each language has its own URL. Old uuid URLs and other-language slugs redirect with 301 to the right slug. Carts, orders and pricing do not change.

## 2. Current state (verified)

- Route `src/routes/(site)/_store/$lang/product.$productId.tsx` (URL `/$lang/print/$productId`); loader calls `getShopSeo` and `prefetchProduct` with the id.
- `productPath(language, productId)` in `src/lib/shared/content/store-paths.ts:46`; segment `print` is the same in pt, en, es.
- Collections use a global unique slug: route `collection.$slug.tsx`, `collectionPath`. `product_categories` and `collections` slugs come from `make_slug()` and the `catalog_slug()` trigger, immutable (`supabase/migrations/20261005000300_catalog.sql:34-82`).
- `products` has no slug (`:238`). `products.name` is Portuguese only (`shop-content-i18n.md` section 3).
- Per-language product names do not exist as a name. The only translatable product text is `site_product_listings.title` jsonb `{pt,en,es}` (max 80, empty pt means the ERP name), `20261009000800_site_showcase.sql:50-57`, writable with `site.catalog`. The i18n design (`shop-content-i18n.md` section 4) keeps ERP as the pt source and CMS as per-language overrides, fallback language, then pt, then ERP. The shop does not read the title yet.
- `shop_catalog`, `shop_product(p_market, p_product uuid, p_currency)` (`20270203000610_multi_currency_shop.sql:407, 471`) key by uuid.
- Id consumers: `product-card.tsx`, `unavailable-card.tsx`, `account/favorites-list.tsx`, `shop-breadcrumbs.tsx`, `lib/shared/content/link.ts:160` (CMS link `product` stores `productId`), `lib/site/shop/seo.ts` (canonical, hreflang, JSON-LD, ItemList, sitemap owners `:283-291`), `seo.functions.ts:71-85`.
- Analytics classifier reads the product from the path with a UUID regex (`src/lib/shared/analytics/render-classify.ts:208`).
- Cart, checkout and tracking use variant and product ids, not URLs.
- Redirect table `site_redirects` exists (`20261009001100_site_quality.sql:14`) but is path-to-path and manual; not suitable for generated product redirects.

## 3. Proposed design

Tables
- `product_slugs(product_id, locale, slug, created_at)`; primary key `(product_id, locale)`; `unique (locale, slug)`; `locale in (pt,en,es)` (same set as `SUPPORTED_LANGUAGES`). Current slug of each product per locale.
- `product_slug_history(product_id, locale, slug, created_at)`; `unique (locale, slug)`. Every slug ever issued, current included, so lookup and redirects use one table.
- Immutable per locale: a trigger rejects UPDATE and DELETE of `slug`. Rows are inserted once per `(product, locale)`.
- Writes only by a SECURITY DEFINER function (`has_action('site.catalog')`); RLS select open to the shop functions only. New permissions are not needed.

Name source per locale
- pt: `site_product_listings.title->>'pt'`, else `products.name`.
- en, es: `site_product_listings.title->>locale`, only if non-empty. No name means no row for that locale.

Fallback when a locale has no name yet
- Resolution for `(locale, product)`: own slug if present, else the pt slug. The en page then renders at `/en/print/{pt-slug}`, with canonical to itself and hreflang for en and es pointing to the same path until their slug exists.
- The en URL `/en/print/{pt-slug}` is a valid fallback URL, not a redirect, so it must not 301 to `/pt/...`.
- Cross-locale uniqueness: a pt slug used as en fallback can collide with a real en slug of another product. Resolution order for `(locale, slug)`: own-locale slug first, then fallback to pt. Generation of an en slug rejects any value that equals a pt slug of a different product.

Generation rules
- Unaccent, lowercase, non-alphanumerics to `-`, trim `-`, max 80 (cut at a word boundary), reuse `make_slug()`. The current `translate` list covers Latin accents used in pt and es; the en and es sets need no extra rules.
- Collision inside a locale: `-2`, `-3`. Never a bare uuid shape. Empty result or reserved words (`new`, `edit`, `null`, `undefined`) become `print`, then suffix.
- The slug is generated once, when the name for that locale first becomes non-empty (product created or listing title first translated). Later name changes never change it.

Name change and later translation
- Rename: slug stays (immutable). The slug may no longer match the name; accepted.
- Translating later: inserting the en slug makes `/en/print/{pt-slug}` redirect (301) to `/en/print/{en-slug}`. The pt slug stays valid for pt.

Lookup and redirects
- New `shop_product_ref(p_locale, p_ref text)` returns `{id, canonical_slug, matched}`:
  - ref is a uuid: resolve, 301 to `/{locale}/print/{canonical_slug}`.
  - ref matches `(locale, slug)` current: serve 200.
  - ref matches another locale's slug in history: 301 to the requested locale's slug (locale mismatch).
  - ref matches a pt slug while the locale slug exists: 301 to the locale slug.
  - Otherwise not found. Query string `?country=` is preserved on every 301.
- `shop_product` and `shop_catalog` take `p_locale` and return `slug`. Cart, favorites and orders stay on ids.

SEO
- Canonical: the locale's current slug URL. hreflang: one entry per locale pointing to each locale's slug, plus `x-default` to pt. Where a locale has no slug yet, it uses the pt slug path.
- JSON-LD `url`, ItemList and sitemap entries use the locale slug. `seo.ts` inputs change from `productIdsByMarket` to records with slugs per locale.
- The uuid and wrong-locale URLs never carry a canonical; they redirect.

CMS links and analytics
- `ContentLink` `product` keeps `productId`; `link.ts` resolves to the locale slug at render time.
- `render-classify.ts` classifies `/print/{slug}` through the resolver; keep the UUID branch during transition.

Backfill (pt first)
- Migration one: create tables, backfill `pt` for every product (draft and archived too) in `created_at, id` order with the rules above.
- Then en and es from existing `site_product_listings.title` values where non-empty, in a second statement or later migration.

Tests (Vitest, plus `check:consistency`)
- Slug helper: accents, symbols, long, empty, uuid-shaped, reserved, collision suffix.
- Immutability on rename and on slug update.
- Resolver: uuid, current slug, other-locale slug, pt fallback, unknown; query string preserved.
- `seo.test.ts`: canonical and hreflang per locale, with and without a translated slug; sitemap and JSON-LD.
- `productPath` and `link.ts` per locale; `render-classify.test.ts` for slug and legacy uuid.

## 4. Rollout order

1. Migration: tables, triggers, pt backfill, `shop_product_ref`, `slug` in shop functions. `npm run db:types`, `check:consistency`.
2. Server and types: resolver, `p_locale`, `catalog-types.ts`, `catalog.functions.ts`, `seo.functions.ts`; route accepts uuid or slug.
3. Links and SEO: `productPath`, cards, breadcrumbs, favorites, CMS link, `seo.ts`, sitemap.
4. Turn on 301s (uuid, wrong locale); update analytics classifier.
5. Generate en and es slugs when the shop starts reading listing titles (depends on the i18n backlog).

Steps 1 to 3 are backwards compatible; 301s go live only after links emit slugs.

## 5. Risks

- SEO: indexed uuid URLs need a permanent 301; never serve 200 on both uuid and slug.
- Fallback URLs (`/en/print/{pt-slug}`) can look duplicated against pt; canonical must point to the locale's own URL and hreflang must be consistent.
- Slug history grows forever; it is small and must never be purged (old links keep working).
- Slug and visible name drift after a rename.
- Dependency: en and es slugs need en and es names; the shop does not read translated titles yet.
- Cached and shared links: covered by the permanent redirects. Purge edge cache after rollout.
- Lovable-connected repo: forward-only migrations, no history rewrite, no editing applied migrations.

## 6. Open decisions for the owner

1. Slug editable by staff or automatic only? Recommendation: automatic and immutable at launch; an editable field later, written through history.
2. Slug stays stable after a rename? Recommendation: yes, always.
3. When a name is translated later, create the en or es slug immediately and 301 the old pt-slug URL for that locale? Recommendation: yes, create on first non-empty title and 301 the fallback URL.
4. Locale mismatch (`/en/print/{pt-slug-of-other-product}`, or an es slug under `/en`)? Recommendation: 301 to the requested locale's slug when it exists, else serve the pt-slug fallback, never 404 for a known slug.
5. Collision suffix style: `-2` or random 4 characters as collections do? Recommendation: `-2`.
6. Keep the `print` segment equal in all languages? Recommendation: yes, out of scope here.
