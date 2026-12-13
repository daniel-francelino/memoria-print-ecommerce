# SEO and GEO analysis

Scope: code review (read-only) of public store and CMS SEO. Date: 2026-12-07.
Paths below are relative to `src/` unless stated. Live checks: `https://memoriaprint.pt` (`src/lib/shared/contact.ts:4`) returned HTTP 503, `Retry-After: 3600` for `/robots.txt` and `/llms.txt`. Everything about the live site is **unverified**.

Legend: **V** = verified in code (file:line). **A** = assumption or needs live check.

## 1. Technical findings

| # | Finding | Evidence | Impact |
|---|---|---|---|
| T1 | en/es product URLs canonicalise to pt. `productSeo` builds canonical with the default language `pt`, so `/en/print/<id>` and `/es/print/<id>` point to `/pt/print/<id>`. | V `lib/site/shop/seo.functions.ts:85`, `lib/site/shop/seo.ts:81`, `lib/shared/content/store-paths.ts:46-47` | High. en/es product pages are treated as duplicates and not indexed. |
| T2 | Product hreflang has the same href for every language. `buildHreflangLinks` passes no language, so every hreflang entry points to the pt URL. | V `lib/site/shop/seo.ts:114-131` (shopUrl at :122 without language) | High. Hreflang is invalid for products. |
| T3 | Product sitemap lists only pt product URLs. | V `lib/site/shop/seo.ts:287-294` | Medium. en/es product URLs are not submitted. |
| T4 | Product URLs carry only a UUID, no slug (`/pt/print/<uuid>`). | V `lib/shared/content/store-paths.ts:46-47`, `seo.ts:82-83` | Medium. No keyword in URL. Slugs need a migration plus 301s. Keep UUID as stable key. |
| T5 | Product page title and H1 use the ERP product name, one language only. | V `lib/site/shop/seo.functions.ts:99`; ERP `name` in SQL (`supabase/migrations/20270203000610_multi_currency_shop.sql`, `shop_product` around :526); H1 `components/site/shop/product-detail.tsx:45` | High. en/es titles and H1s are Portuguese. |
| T6 | Product meta and JSON-LD description are Portuguese only, and the fallback suffix is hardcoded in Portuguese. | V `lib/site/shop/product-description.ts:18,58-59`, `lib/site/shop/showcase-join.ts:78`, `seo.functions.ts:51-52,100` | High. The rich multilingual descriptions do not reach meta or JSON-LD outside pt. |
| T7 | Unavailable or missing products return 200 with `noindex,follow`. Title falls back to the generic "Print \| Memoria Print". | V `seo.functions.ts:89`, `seo.ts:62-69,304-309`, `routes/(site)/_store/$lang/product.$productId.tsx:46-49`, `components/site/shop/unavailable-product.tsx:41` | Medium. Soft 404 pattern. See section 5 for the recommended status policy. |
| T8 | Product JSON-LD is thin. It has `name`, `description`, `url`, `offers` (price, currency). Missing: `image`, `sku`, `brand`, `gtin`/`mpn`, `availability`, `itemCondition`, `shippingDetails`, `hasMerchantReturnPolicy`, `priceValidUntil`. | V `lib/site/shop/seo.ts:149-179` | High for rich results and merchant and AI shopping feeds. |
| T9 | JSON-LD price market can differ from the visible price. SSR chooses `owners[0]` when no `country` param is passed; the UI uses the stored country on the client. | V `seo.functions.ts:88`, `components/site/shop/use-selected-market.ts:11-15` | Medium. Google requires the markup price to match the visible price. Check on live. |
| T10 | Shop pages have no Open Graph or Twitter tags. `buildShopHead` emits only title, description, robots, canonical, alternates and JSON-LD. Root `og:title` may leak to shop pages (merge behaviour not verified). | V `seo.ts:298-323`; root tags `routes/__root.tsx:86-103` | High for social and link previews, and for AI answer cards that use OG data. |
| T11 | Root document has no canonical and no `og:image`. Twitter card is `summary_large_image` without an image. | V `routes/__root.tsx:79-112` | Medium. |
| T12 | Root title tagline is hardcoded and differs from the CMS SEO default. | V `routes/__root.tsx:86` ("Arte mural nascida de memórias") vs seed `supabase/migrations/20261009000700_site_cms.sql:80-84` ("Há memórias à espera de uma parede") | Medium. Brand message inconsistency in SERPs. |
| T13 | en/es CMS pages fall back to Portuguese text. The en/es `seo_defaults` are empty and `pick()` falls back to pt. | V `lib/shared/content/public-page.ts:55-56,67-78`; seed `20261009000700_site_cms.sql:80-84` (en/es `''`) | High. Non-pt pages are indexed with Portuguese descriptions. |
| T14 | `x-default` conflicts. Shop uses pt (`seo.ts:102,129`). CMS uses `languages.fallback`, which the seed sets to `en` (`20261009000700_site_cms.sql:79`; `public-page.ts:89-90`; `sitemap.ts:22,53`). | V (live CMS setting unverified) | High. Mixed signals on the default language. |
| T15 | Redirect for unprefixed paths is 302, not 301. | V `lib/shared/content/public-page.ts:119-124` | Low now, important after any URL change. |
| T16 | robots.txt disallows noindexed CMS pages. Google cannot see their `noindex`, so they can stay indexed. | V `lib/shared/content/sitemap.ts:84-85` | Medium. |
| T17 | robots.txt has no AI-crawler rules and no shop-specific disallows. Crawlers are allowed by default. | V `lib/shared/content/sitemap.ts:76-89` | Decision needed (section 6). |
| T18 | Sitemap `lastmod` is the publish date for every URL, not per-entity. Products are capped at 480 with no sitemap index. | V `sitemap.ts:18`; `seo.functions.ts:44,200` | Low to medium. |
| T19 | Collection SEO is correct. Refined or filtered listings are `noindex`, missing slugs return 404, and collection hreflang is pt/en/es with x-default. | V `seo.functions.ts:155-156,183`; `collection.$slug.tsx:32`; `seo.ts:94-103` | Positive. |
| T20 | Account, bag, checkout, track, thanks, waitlist and newsletter confirm pages are `noindex`. | V `routes/(site)/_store/bag.tsx:22-26`, `checkout.tsx:21-28`, `track.tsx:9-15`, `thanks.tsx:10-16`, account `_auth/*` | Positive. Keep. |
| T21 | Rendering uses SSR with dehydrated query state. Product body uses a client query seeded by the loader. Crawlers should get the head and JSON-LD; body text depends on hydration. | V `src/router.tsx:7-44`, `product.$productId.tsx:34-49,57,72-93`; A that body HTML is present (curl on live needed). | Medium. |
| T22 | Home JSON-LD is Organization (no logo, no contact, `sameAs` only Instagram) and WebSite (no SearchAction). ItemList names are Portuguese only. | V `seo.functions.ts` (`getHomeJsonLd`, `homeItemList`), `seo.ts:188-204`, `lib/shared/contact.ts:3` | Medium. |
| T23 | Dead code: the index branch of `getShopSeo` with `page` is unused. Only the product route calls it. | V `seo.functions.ts:123-130`; grep of usages | Low. Cleanup. |
| T24 | Image alt text is present and the gallery image is eager. Decorative hero and story images use `alt=""`. Alt falls back to pt. | V `shop/image-source.ts:6-7`, `product-gallery.tsx:13`, `home/hero-section.tsx:75-76`, `home/story-section.tsx:26,41` | Positive. Alt text should be localised per language. |
| T25 | Google Fonts is a render-blocking stylesheet (`display=swap` present). | V `routes/__root.tsx:111-121` | Low to medium for LCP. Self-host or preload. |
| T26 | URL and language prefixes. Public product path `/print/` is rewritten to internal `/product/`. | V `src/router.tsx:21-30`, `lib/shared/content/store-paths.ts:27-29` | Positive. Works. |

## 2. Content and on-page

| Area | Status | Evidence / note |
|---|---|---|
| Product descriptions | Rich text, multilingual in ERP/CMS. Feed to meta and JSON-LD is pt only (T6). | `product-description.ts`, `showcase-join.ts:73-79` |
| Product titles and H1 | ERP single-language name (T5). | `seo.functions.ts:99` |
| Collection pages | Good structure: BreadcrumbList and ItemList, pt/en/es hreflang. Missing: `CollectionPage` type. | `seo.functions.ts:161-182`, `seo.ts:206-250` |
| Home | Hero H1, Organization and WebSite JSON-LD. CMS-driven copy (not in repo). | `routes/(site)/index.tsx:19-39`, `hero-section.tsx:103` |
| "A história" (story) | CMS page, content is not in the repo. Unverified. | `docs/historico/plano-prints-personalizados-e-autorais.md` |
| Policies (shipping, returns, privacy, terms) | Privacy link text exists (`shop-texts.ts:867,900`). No dedicated shipping, returns or terms routes found in `routes/`. Returns exist in ERP only (`supabase/migrations/20270128000100_returns.sql`). Unverified on live. | Required for E-E-A-T and merchant listings. |
| FAQ | Generic CMS FAQ block exists (`render/generic-faq.tsx`). No FAQPage JSON-LD found. | Opportunity for answer-style content. |
| Reviews and ratings | No review or AggregateRating markup in shop SEO code. | Needs a review source before markup. |
| Geo (Portugal) | `og:locale` pt_PT, en_US, es_ES (`__root.tsx:101-103`). Market hreflang like `pt-PT` only on products. No PT address or local business data in Organization. | Add local signals (section 3). |

## 3. GEO and AI visibility

| Item | Status | Recommendation |
|---|---|---|
| llms.txt | Not found in code. Live returned 503 (unverified). | Create a concise `llms.txt` listing key pages in pt, en, es, with product and collection indexes. Owner-content approves the copy. |
| AI crawler policy | No rules. All bots allowed (T17). | Decide per bot (section 6). Options: allow OAI-SearchBot, PerplexityBot, Googlebot and Google-Extended for visibility; block training-only bots if the owner prefers. |
| Entity clarity | Name consistent ("Memoria Print"). `sameAs` has only Instagram. No logo, no founder or artist entity. | Expand Organization: logo, sameAs (Instagram, marketplaces, Google Business Profile), address or area served (Portugal), contactPoint. Consider Wikidata entry if notability allows. |
| Product feeds | No feed code found. | Plan Google Merchant Center (free listings) and a structured feed. Requires T8 fields. |
| Quotable content | Few answer-style pages in code. | Add guides: what a giclée or art print is, paper and size guide, shipping to Portugal, personalised print process. |
| Citations and backlinks | Not assessed in code. | Owner to pursue Portuguese design blogs, press, marketplaces, Instagram @memoriaprint_. |
| Multilingual | pt-PT is the store copy. Brazil-themed collection may attract pt-BR queries. | Keep pt-PT for PT market. Target pt-BR only if a Brazil market is opened. |

### Priority queries (initial list, not validated with search data)

1. posters ilustrados Porto
2. prints Porto Ribeira
3. presentes decoração Porto
4. arte nordeste brasileiro quadros
5. prints autorais Portugal
6. art print Porto (en)
7. láminas arte Oporto (es)
8. quadro personalizado com memória (personalised, pt)

## 4. Competitive snapshot

Not completed in this pass. Budget was spent on code analysis and live checks were blocked (503). Follow-up: 3 to 5 PT/EU art-print shops, their structured data, and their en/es coverage.

## 5. Roadmap

Effort: S, M, L. Owner: dev = developer, content = owner-content, biz = owner-business.

### P0 (blocking or quick wins)

| ID | Item | Effort | Owner | Acceptance criteria |
|---|---|---|---|---|
| P0-1 | Canonical and hreflang per language for products (T1, T2). Canonical = own language URL. Hreflang points to each language URL. | M | dev | For `/en/print/<id>`, canonical is the en URL. hreflang has pt, en, es hrefs with distinct URLs and x-default. Tests cover it. |
| P0-2 | Localise product title, H1, meta description and JSON-LD name and description to the request language, with pt fallback (T5, T6). | M | dev | en/es pages show localised title and description when available. Fallback suffix uses the request language. |
| P0-3 | Fill en/es CMS SEO defaults and stop pt fallback for en/es where content exists (T13). | S | content | en/es `seo_defaults` and page SEO filled. Head shows target-language text. |
| P0-4 | Align `x-default` across CMS and shop (T14). Confirm the live `languages.fallback` value first. | S | dev + biz | One x-default target, consistent in sitemap and heads. |
| P0-5 | Add Open Graph and Twitter tags to shop heads, with product image as `og:image` (T10). | S | dev | Product and collection pages have og:title, og:description, og:image, og:url. |
| P0-6 | Enrich Product JSON-LD: `image`, `sku`, `brand`, `availability`, `itemCondition`, `shippingDetails`, `hasMerchantReturnPolicy` (T8). Keep price equal to visible price (T9). | M | dev + biz | Rich Results Test passes for a sample product. Shipping and returns values approved by owner-business. |
| P0-7 | Unavailable products: keep 200 with noindex until removed; return 404 or 410 when the product no longer exists. See section 5 note. | S | dev | Deleted UUID returns 404 or 410. Sold-out product keeps noindex and no Product schema with stock. |
| P0-8 | Decide AI crawler policy and publish explicit robots rules (T17). | S | biz | robots.txt has named rules per bot as decided. |

### P1

| ID | Item | Effort | Owner | Acceptance criteria |
|---|---|---|---|---|
| P1-1 | Root canonical and `og:image`; reconcile tagline with CMS SEO default (T11, T12). | S | dev + content | Single brand tagline. Root has og:image. |
| P1-2 | Stop disallowing noindexed CMS pages in robots (T16). | S | dev | robots no longer disallows noindex pages. |
| P1-3 | Use 301 for unprefixed CMS redirects (T15). | S | dev | Response status 301. |
| P1-4 | Expand Organization JSON-LD (logo, sameAs, areaServed, contactPoint) (section 3). | S | dev + biz | Validates. |
| P1-5 | Product sitemap with en/es URLs and per-language hreflang (T3). Use sitemap index when above 480 entries (T18). | M | dev | All products in all active languages listed. |
| P1-6 | Publish `llms.txt` and FAQ or policy pages (shipping, returns, privacy, terms, size guide). | M | content + biz | Pages live in all languages. FAQPage markup only if FAQ is visible. |
| P1-7 | Collection pages: CollectionPage type and slug-based URLs confirmed (T19). | S | dev | Schema validates. |
| P1-8 | Merchant Center feed. | L | biz + dev | Feed accepted; free listings approved. |

### P2

| ID | Item | Effort | Owner | Acceptance criteria |
|---|---|---|---|---|
| P2-1 | Product slugs with 301 from UUID path (T4). Only after P0 is stable. | L | dev | Old UUID URLs 301 to slug URLs. |
| P2-2 | Self-host fonts or preload (T25). Measure LCP. | M | dev | LCP improves on mobile field data. |
| P2-3 | Localise image alt text per language (T24). | S | dev | Alt in request language. |
| P2-4 | Clean dead index branch in `getShopSeo` (T23). | S | dev | No behaviour change. |
| P2-5 | Quotable guides (giclée, paper, sizes, shipping). | M | content | Published in all languages. |
| P2-6 | Citations, backlinks, press. | L | biz | Tracked. |

## 6. Decisions needed from the owner

1. AI crawler policy: allow or deny each of GPTBot, OAI-SearchBot, ChatGPT-User, PerplexityBot, Google-Extended, ClaudeBot, Applebot-Extended, CCBot.
2. Live domain: confirm `memoriaprint.pt` is the canonical public origin. Confirm production `SITE_URL` value.
3. Markets: which markets are live, and whether pt-BR is in scope.
4. Default language (x-default): pt-PT or en. Confirm live `languages.fallback`.
5. Google Merchant Center account and product feed approval.
6. Reviews: whether to collect and show customer reviews (needed for rating markup).
7. Unavailable product policy: 404 or 410 after deletion, noindex while sold out.
8. Shipping, returns and tax copy for JSON-LD `shippingDetails` and `hasMerchantReturnPolicy` (also pending tax decision in CLAUDE.md section 4).
9. Story page and policy pages content and ownership.

## 7. Verification status

| Item | Status |
|---|---|
| All V items above | Verified by reading code at the cited lines. |
| Live robots.txt, llms.txt, HTML head, status codes | Unverified. Production returned 503 with Retry-After 3600. |
| Body HTML for crawlers (SSR of product body) | Unverified. |
| Live `languages.fallback` and `seo_defaults` values | Unverified. Seed values only. |
| Core Web Vitals and JS size | Unverified. No measurement in this pass. |
| Competitor analysis | Not done. |
