# SEO implementation plan

Scope: check of `docs/design/Plano de SEO – Memoria Print.md` against the code, and a backlog for developers. Read-only analysis; no production code changed. Paths are relative to the repo root. Live site was **not** fetched in this pass (coordinator stop), so every live HTML claim is CANNOT VERIFY.

Verdicts: CONFIRMED · WRONG · PARTLY · CANNOT VERIFY.

## A. Verification of the plan's claims

### A1. Generation and server rendering

| # | Plan claim | Verdict | Evidence |
|---|---|---|---|
| 1 | Titles/meta of CMS pages are built per page with CMS fallbacks | CONFIRMED | `src/lib/shared/content/public-page.ts:61-95` (`buildHead`), emitted by `src/lib/site/public/public-load.ts:20-56` in route `head()` (`src/routes/(site)/$.tsx:12`, `$lang.index.tsx:8`, `index.tsx:29`) |
| 2 | Product title/meta from the shop | CONFIRMED (logic) | `src/lib/site/shop/seo.functions.ts:113-150` (`productSeo`), `src/lib/site/shop/seo.ts:468-494` (`buildShopHead`), used in `src/routes/(site)/_store/$lang/product.$productId.tsx:55-72` |
| 3 | Schema is in the head | CONFIRMED (logic) | `seo.ts:492` puts JSON-LD in `scripts`; home JSON-LD in `src/routes/(site)/index.tsx:29-32` |
| 4 | Schema/HTML is only there after hydration | CANNOT VERIFY (live). Code says head is server-side (TanStack head). Product body is a client `useQuery` seeded by the loader (`product.$productId.tsx:66,89`; `src/router.tsx:8-13,33-42` dehydrates `ShopProduct`). Whether body text is in the initial HTML needs curl/Inspeção de URL. | |
| 5 | Plan says "Vercel", pre-render needed | WRONG. Hosting is Cloudflare (`vite.config.ts` nitro preset `cloudflare-module`; `.output/nitro.json`). SSR is already on (`src/server.ts`, `src/start.ts`). Pre-rendering is not the fix; check live HTML. | |
| 6 | Robots allows all except `/admin`, `/s/`, `/o/`; sitemap declared | CONFIRMED | `src/lib/shared/content/sitemap.ts:76-87` |
| 7 | Sitemap has 94 URLs | CANNOT VERIFY. Count is data-driven (`src/lib/site/shop/seo.functions.ts:251-281`, cap 5000 at `seo.functions.ts:62`). | |
| 8 | Home/catalog/collections have hreflang pt, en, es | CONFIRMED | `seo.ts:121-130` (`buildCatalogAlternates`), `seo.ts:422-431` (sitemap), `public-page.ts:82-93` (CMS) |
| 9 | Product pages exist only in /pt | CONFIRMED | `seo.ts:17` (`TRANSLATED_PRODUCT_CONTENT_READY = false`), `seo.ts:138-149`, `seo.functions.ts:145` (en/es `noindex`) |
| 10 | Product sitemap lists pt URLs only | CONFIRMED | `seo.ts:440-445` (`productIndexableLanguages`) |
| 11 | Product hreflang | Plan silent; code gives pt + x-default only | `seo.ts:151-161` |
| 12 | Home title "Início · Memoria Print" | CONFIRMED (logic). Path: CMS title empty → `${named} · Memoria Print` (`public-page.ts:71`); home page named "Início" (`supabase/migrations/20261014000100_cms_dynamic.sql:273`). Live value CANNOT VERIFY. | |
| 13 | Home meta description quoted in the plan | CANNOT VERIFY. Root fallback in code is different (`src/routes/__root.tsx:53-55`); home value is DB content. | |
| 14 | Product title "A Ribeira ao Luar \| Memoria Print" | CONFIRMED pattern (`seo.ts:472`); name value CANNOT VERIFY. | |
| 15 | Product meta about 300 characters, no length limit | PARTLY. Source is the product `description` (`seo.functions.ts:143`), or a hard-coded suffix if empty (`seo.functions.ts:67-68`). No truncation in `buildShopHead` (`seo.ts:472-478`). Actual length CANNOT VERIFY (text is in DB). | |
| 16 | Product schema has name, image, SKU, brand, price 24,99 EUR, InStock | CONFIRMED. `seo.ts:267-278`; brand fixed "Memoria Print" (`seo.ts:275`); SKU only with one variant (`seo.ts:274`); price from variants (`seo.ts:236-263`). InStock is **hard-coded** (`seo.ts:226`), even when sold out. | |
| 17 | Schema has no shipping/returns | CONFIRMED. Not in `buildProductJsonLd`. | |
| 18 | Breadcrumb and Organization to add | PARTLY. BreadcrumbList exists only on the collection and catalogue pages (`seo.functions.ts:204-209`; not called in `productSeo`). Organization exists on home (`seo.functions.ts:306`; `seo.ts:289-302`), with logo = favicon (`seo.ts:28,294`), `areaServed: "PT"`, support email, sameAs Instagram only. | |
| 19 | Alt text descriptive, hashed file names | CANNOT VERIFY in this pass. Earlier audit (`docs/auditorias/seo-geo-analysis.md` T24) says alt is present. | |
| 20 | Catalogue has no H1; body showed footer only | CANNOT VERIFY (live). Catalogue view not reviewed in this pass. | |
| 21 | Porto collection: title "Pelas ruas do Porto", URL "recortes-do-porto", shows 24 of 26 until "Mostrar mais" | Title and slug are ERP data. Slug appears only in dev seeds (`supabase/seeders/dev/002_prod_snapshot.sql`, backfill draft). Prod value and 24/26 CANNOT VERIFY. The JSON-LD ItemList only includes the first batch (`seo.functions.ts:197`, `FIRST_BATCH = 1`); body HTML CANNOT VERIFY. | |

### A2. Canonical, host and redirects

| # | Plan claim | Verdict | Evidence |
|---|---|---|---|
| 22 | Canonical and sitemap use the apex (no www) | CONFIRMED in code. Shop base = env `SITE_URL` with fallback constant (`src/lib/shared/contact.ts:4`; `seo.functions.ts:81-82`; `seo.ts:91-96`). CMS base = DB setting `contacts.siteUrl` (`public-page.ts:58-59`; `sitemap.ts:14`), seeded to the apex (`supabase/migrations/20261009000700_site_cms.sql:72`), editable (`src/components/cms/settings/settings-contacts-form.tsx:84-85`). Effective value in production depends on the env and DB, not checked. | |
| 23 | Pages serve on www | CANNOT VERIFY (live / Cloudflare). | |
| 24 | www to apex 301 exists | CANNOT VERIFY. No www handling in `src/` or config. Not in repo. | |
| 25 | Who owns the www redirect | Not the repo. Cloudflare dashboard (DNS / Redirect Rule / Workers custom domain). Owner: account/DNS owner. | |
| 26 | `?country=PT` on internal links | CONFIRMED. Product cards pass `search={{ country }}` (`src/components/site/shop/product-card.tsx:73,100,113`) from the selected market's `countryCode` (`src/components/site/shop/use-open-listing.ts:49`). The click handler `src/components/site/render/use-internal-links.ts` does **not** add it. | |
| 27 | Parameter creates duplicate URLs | PARTLY. Canonical strips it (`seo.functions.ts:121`), so no canonical conflict. Crawlable parameter variants still exist, and the SSR market is wrong by design (see 28). | |
| 28 | (implicit) SSR vs client market | CONFIRMED. `readServerCountry` returns null (`src/lib/site/shop/market-store.ts:31`), so SSR uses the first market (`open-market.ts:5-6`); client uses the stored cookie (`use-selected-market.ts:13-14`). The price on first paint can differ from the client. | |
| 29 | 301 www → apex | Not in code: see 24. | |

### A3. Collection slug and redirects

| # | Claim | Verdict | Evidence |
|---|---|---|---|
| 30 | CMS redirects can do 301 for a slug rename | PARTLY. CMS redirects are a table (`site_redirects`: `from_path`, `to_target`, `status_code` 301/302) saved by `site_save_redirect` (`supabase/migrations/20261009001100_site_quality.sql:41-67`). Applied in `public-page.ts:166-181` only for CMS paths that reach the `$` catch-all. Store routes `/$lang/colecao/$slug` match first (`src/routes/(site)/_store/$lang/collection.$slug.tsx`), so the CMS table is not guaranteed to run for the collection URL. Routing precedence CANNOT VERIFY at runtime. Reserved paths include `/catalog` (`20261009001100_site_quality.sql:35`). | |
| 31 | How slugs are stored | ERP data, not code. `collections.slug` is generated from the name by trigger `catalog_slug` (`supabase/migrations/20261005000300_catalog.sql:59-81,226-228`). **On UPDATE the trigger resets slug to the old value** (`catalog.sql:65-68`). A plain `UPDATE ... SET slug` will be reverted. | |
| 32 | Safe rename | A new migration (never edit the old one) that changes `catalog_slug()` to allow an explicit slug change, or adds a separate URL-slug column, then updates the row. Canonicals, sitemap, breadcrumbs and hreflang use `collection.slug` (`seo.functions.ts:192,224`; `seo.ts:316,377-390`), so they follow the new value automatically. Old URL needs a 301 in the store route or a CMS redirect, verified in a browser. | |

### A4. Product locales and content model

| # | Claim | Verdict | Evidence |
|---|---|---|---|
| 33 | Product pages only /pt | CONFIRMED (see 9). Routes exist for all three languages (`product.$productId.tsx:37-49`), en/es are noindex. | |
| 34 | Product texts translatable in DB | CANNOT VERIFY in this pass. Audit says product name is single-language ERP text and rich description is multilingual (`docs/auditorias/seo-geo-analysis.md` T5/T6). Shop UI texts exist for en/es (`src/lib/site/shop/shop-texts.ts`). | |
| 35 | Hreflang reciprocity | Not possible until products have en/es slugs and content. Code: `seo.ts:151-161` and `seo.ts:138-149` require `translated` and a slug per language. | |

### A5. Titles, meta and templates

| # | Claim | Verdict | Evidence |
|---|---|---|---|
| 36 | Title/description models mapped to code | PARTLY. Shop title = name + " \| Memoria Print" (`seo.ts:472`). CMS = own title, else "<name> · Memoria Print", else default (`public-page.ts:71`). Two separators, no length limit. The plan's per-print pattern ("Nome: poster de [lugar] \| Memoria Print") needs a template plus a per-product descriptor field (none in shop SEO). | |
| 37 | Limits 61/118 vs 60/155 | Plan is inconsistent (see E3). No code enforces either. | |
| 38 | Root defaults | CONFIRMED. `src/routes/__root.tsx:51-55` title "Memoria Print: Arte mural nascida de memórias"; no canonical, no og:image (`__root.tsx:79-112`). | |

### A6. Items the plan leaves out but the code shows

| Item | Verdict | Evidence |
|---|---|---|
| Open Graph on shop pages | WRONG in the earlier audit (T10). `openGraphMeta` is emitted when `seo` exists. | `seo.ts:449-466,480` |
| en/es canonical goes to pt | PARTLY WRONG in earlier audit (T1). Canonical is own-language (`seo.functions.ts:121`). JSON-LD `url` uses pt when not translated (`seo.ts:241-245`). | |
| Product hreflang same href everywhere | WRONG now (T2). Only pt + x-default (`seo.ts:151-161`). | |
| robots disallows noindex CMS pages | WRONG (T16). robots only disallows `/admin`, `/s/`, `/o/` (`sitemap.ts:76-87`). The earlier audit cited the Sitemap line. | |
| Product sitemap capped at 480 | WRONG (T18). Cap is 5000 (`seo.functions.ts:62`). | |
| Root tagline vs CMS seed | CONFIRMED (T12). `__root.tsx:51` vs seed `20261009000700_site_cms.sql:81`. | |
| SSR market mismatch | CONFIRMED (T9, see 28). | |
| x-default conflict | CONFIRMED (T14). Shop x-default = pt (`seo.ts:160`); CMS x-default = `languages.fallback` (`public-page.ts:88-91`, `sitemap.ts:53`). Seed value CANNOT VERIFY in this pass. | |
| Unprefixed CMS redirect is 302 | CONFIRMED (T15). `public-page.ts:123,190`. | |

## B. Work split

| Plan step | Code work (Claude/developer) | Owner / account / DNS | Owner content approval |
|---|---|---|---|
| 1 Search Console and Bing | none | Yes (DNS TXT, accounts) | no |
| 2 Confirm what Google sees | Investigation script only | Inspeção de URL access | no |
| 3 Host, tags, collection rename | WP-03, WP-05, WP-06, WP-07 | Cloudflare 301 www → apex (DNS owner); decide host (D1) | no |
| 4 Titles and descriptions | WP-08, WP-09 | no | yes (wording) |
| 5 Page copy | Placement of blocks in CMS | no | yes (all copy) |
| 6 Schema and images | WP-10, WP-11, WP-12, WP-13 | Policy text for shipping and returns | yes (policy text) |
| 7 Product pages in en/es | WP-14 (flag and wiring) | Translations approved | yes |
| 8 Shipping, prices, taxes by country | Shipping display in schema only | Shipping rules; VAT **deferred by owner**, not proposed here | yes |
| 9 Merchant Center | Feed (later) | Account | yes |
| 10 Guides and target pages | Routes/blocks only | no | yes (all copy) |
| 11 Links and mentions | none | Owner sends outreach | yes |
| 12 Review with data | Report | Search Console data | no |

## C. Backlog (dependency-ordered; highest impact and lowest risk first)

None of the packages below touches the critical e-commerce zones in CLAUDE.md §4 (checkout, Stripe webhook, Gelato, refunds, customer data, tax). WP-04 changes which market's price the product page displays, not how checkout prices are computed; it is an optional `ecommerce-integrations` look. Agents: `developer` for implementation, `seo-specialist` for SEO intent, `code-reviewer` for all, `test-designer` where a unit test is proposed. Validation for every package: `npm run typecheck`, `npm run lint`, `npm run format:check`; `npm run check:consistency` only if SQL changes. Do not run `npm run build` (memory: no build runs). Do not claim tests passed.

### WP-01 Root canonical, og:image, tagline alignment (S, low risk)
- Objective: root document has a canonical and an og:image; one brand tagline.
- Files: `src/routes/__root.tsx:44-87`.
- Approach: add `links` canonical per route (or rely on child routes); add default og:image from `/favicon.png`-independent asset (owner to supply a 1200x630 image); tagline from constant once D12 is decided.
- Risks: a root canonical could override child canonicals if merged wrongly. Verify child wins.
- Acceptance: home, product and collection HTML each show exactly one canonical (live or local SSR response).
- Depends on: D12, owner image.

### WP-02 Product page BreadcrumbList (S, low risk)
- Objective: product pages get Home > Collections > Product breadcrumb.
- Files: `src/lib/site/shop/seo.functions.ts:113-150` (`productSeo`), `src/lib/site/shop/seo.ts:371-401` (existing builder), `seo.ts:403-409` (`serializeJsonLd` list).
- Approach: add the breadcrumb document to the product JSON-LD array; needs the product's collection slug (resolve from the listing, or omit the middle level if none).
- Risks: breadcrumb URLs must use the canonical language (`seo.ts:372-374`).
- Acceptance: product JSON-LD contains a BreadcrumbList whose item URLs equal the canonical paths and language.
- Depends on: none.

### WP-03 Product JSON-LD availability from stock (M, medium risk)
- Objective: `availability` reflects real stock instead of always InStock.
- Files: `src/lib/site/shop/seo.ts:226,247-263`; product data type in `src/lib/site/shop/catalog-types.ts` (field name CANNOT VERIFY, needs reading before implementing).
- Approach: map variant stock to `InStock` / `OutOfStock`; do not compute price here.
- Risks: stock field may not be exposed to the public catalogue; if not, expose only a boolean.
- Acceptance: a sold-out fixture gives `OutOfStock`; in-stock gives `InStock`.
- Depends on: confirm stock field exposure.

### WP-04 Remove `?country=` from product links (M, medium risk)
- Objective: no parameter variants of product URLs in internal links.
- Files: `src/components/site/shop/product-card.tsx:73,100,113` (remove `search`); `src/routes/(site)/_store/$lang/product.$productId.tsx:37-39,58-64,136-140` (`validateSearch`, `loaderDeps`, market pick); `src/lib/site/shop/market-store.ts:31` (SSR null).
- Approach: product page takes the market from the stored cookie on the client; SSR still uses the default market. Decide whether the SSR default is acceptable (D6). Keep `country` accepted in `validateSearch` so old links still work, and stop emitting it.
- Risks: price displayed first on SSR may be the default market's price for visitors who chose another market. This is a real behaviour change: test a visitor with a stored market.
- Acceptance: no product link in SSR HTML contains `?country=`; old `?country=PT` URLs still render; canonical unchanged.
- Depends on: D6.

### WP-05 Product canonical and hreflang for pt only, JSON-LD url consistency (S, low risk)
- Objective: JSON-LD `url` and `offers.url` always equal the page's canonical.
- Files: `seo.ts:241-245` (uses pt when not translated), `seo.functions.ts:121`.
- Approach: when not translated, the own-language canonical and the JSON-LD url should both be the own-language URL (or both pt for the pt page). Decide the rule with D7 first; for now, no change for pt.
- Acceptance: for `/en/print/<slug>`, canonical and JSON-LD url match.
- Depends on: D7.

### WP-06 Unprefixed CMS redirect status to 301 (S, low risk)
- Objective: 301 for the store-root redirect.
- Files: `src/lib/shared/content/public-page.ts:190` (`/` → `/<lang>` uses 302), `:123` (302 for unprefixed page paths).
- Approach: change to 301 only for paths that will not change language again. Check the redirect loop: `/` → `/pt` must remain stable for visitor languages.
- Acceptance (corrected after implementation): `/` and unprefixed page paths stay 302, because the target depends on the visitor's language and a 301 would be cached and pin other visitors. Only the home redirect for `/<lang>` (language from the URL prefix) is 301. Open: the legacy `/catalog` 301 has a target that can depend on the visitor language when the language is not in the URL (same pinning risk; consider 302 in that case).
- Depends on: none.

### WP-07 One source for the site base URL (M, medium risk)
- Objective: canonical, sitemap, JSON-LD and llms.txt use one base host.
- Files: `src/lib/shared/contact.ts:4`; `src/lib/site/shop/seo.functions.ts:81-82`; `src/lib/shared/content/public-page.ts:58-59`; `src/lib/shared/content/sitemap.ts:14`; `src/routes/(site)/llms[.]txt.ts:9`; `supabase/migrations/20261009000700_site_cms.sql:72` (seed only; do not edit).
- Approach: decide D1 and D2. Then make the CMS `contacts.siteUrl` and env `SITE_URL` agree (validation in CMS settings form, or derive from env). Any change to the stored value is a data change: owner action.
- Risks: wrong value breaks every canonical at once. Stage behind a preview.
- Acceptance: one value per environment, listed in the doc; no canonical on a different host.
- Depends on: D1, D2.

### WP-08 Title and description templates with length limits (M, low risk)
- Objective: shop product titles/descriptions follow a template; no text longer than the limit is emitted unclamped.
- Files: `src/lib/site/shop/seo.ts:468-478` (`buildShopHead`), `seo.functions.ts:99-143`; pure helper in `seo.ts`.
- Approach: pure functions for title and description composition and clamping at word boundaries; no per-product copy written by code.
- Risks: the descriptor (e.g. "poster de Porto") is product data: needs owner input (D4). Until then, fall back to the current name.
- Acceptance: unit tests (test-designer) cover clamp at 60/155 and fallbacks.
- Depends on: D4, D11.

### WP-09 CMS SEO checks for titles and descriptions (S, low risk)
- Objective: flag duplicates and over-length values in the CMS SEO screen.
- Files: `src/components/cms/seo/seo-parts.tsx`, `src/routes/admin/_app/(cms)/site/seo.tsx`, `src/lib/cms/publishing/` checks (names CANNOT VERIFY, read first).
- Approach: warnings only; no blocking.
- Acceptance: over-length title shows a warning in the editor.
- Depends on: D11.

### WP-10 Organization and WebSite JSON-LD (S, low risk, owner data)
- Objective: logo (real logo, not favicon), sameAs list, contact point, area served.
- Files: `src/lib/site/shop/seo.ts:28,289-302`; `src/lib/site/shop/seo.functions.ts:302-316`.
- Approach: logo URL from owner asset; sameAs from settings (Instagram is already set); no address invented.
- Risks: do not add a phone number from WhatsApp (memory: WhatsApp is support-only; do not expose it as business phone without owner decision).
- Acceptance: Organization validates; logo returns 200.
- Depends on: owner logo asset.

### WP-11 Catalogue and collection listing HTML (S to M, investigation first)
- Objective: catalogue has one H1 and a crawlable list; collection pages show a full list in HTML or link to paged URLs.
- Files: `src/components/site/shop/catalog-view.tsx`, `src/routes/(site)/_store/$lang/collection.$slug.tsx`, `collection.index.tsx`, `src/lib/site/shop/seo.functions.ts:194-201` (JSON-LD first batch only).
- Approach: first confirm with live HTML (owner or curl by owner) whether H1 and items are in SSR output. Then decide: render first batch in SSR and keep "Mostrar mais" for more, or paginate with links.
- Risks: changes the catalogue UX; SEO-specialist to confirm.
- Acceptance: live HTML of catalogue and Porto collection contains an H1 and item links.
- Depends on: investigation.

### WP-12 Product H1 and descriptor line (S, low risk)
- Objective: product page has one H1 plus a H2 for specs (size, paper, shipping).
- Files: `src/components/site/shop/product-detail.tsx:45` (H1), section texts in `src/components/site/shop/`.
- Approach: add static UI labels in `shop-texts.ts` (pt-PT); copy from owner.
- Acceptance: one H1; H2 exists; no invented paper or size facts (owner supplies).
- Depends on: owner copy (C5 in B).

### WP-13 Shipping and returns in Product offers (M, low risk to critical zones, owner data)
- Objective: `shippingDetails` and `hasMerchantReturnPolicy` on Product.
- Files: `src/lib/site/shop/seo.ts:236-279`; values from owner-approved constants (new file in `src/lib/site/shop/`), not computed from checkout.
- Approach: constants per market only after owner gives rates, times and return window. No VAT field (deferred by owner).
- Risks: schema must match checkout shipping. Mismatch = policy problem; owner must confirm.
- Acceptance: Rich Results Test passes on a sample product (owner runs it).
- Depends on: D8.

### WP-14 Product en/es pages (L, medium risk, owner content)
- Objective: en and es product pages are indexable with localised title, description, alternates and sitemap entries.
- Files: `seo.ts:17` (flag), `seo.ts:138-161`, `seo.ts:422-445`, `seo.functions.ts:113-150`, `product-description.ts`, `showcase-join.ts:73-79`; DB: new migration for translated product name/descriptions if not present (CANNOT VERIFY current model).
- Approach: flip the flag per language only when content exists; never auto-translate into production without owner approval.
- Risks: noindex is used to hide untranslated pages; flipping too early creates thin pages.
- Acceptance: en page has en canonical, reciprocal hreflang with pt and es, sitemap entries; no pt fallback text in en title/description.
- Depends on: D7, owner translation approval. Review: `code-reviewer` + `seo-specialist`; data model change (if any): `data-integrity-auditor`.

### WP-15 Collection rename to a place-named slug (M, medium risk, data change)
- Objective: Porto collection URL becomes `/colecao/porto` (or chosen slug), with 301 from the old slug.
- Files: new migration in `supabase/migrations/` (never edit `20261005000300_catalog.sql`); `catalog_slug()` function (trigger resets slug on UPDATE, `catalog.sql:65-68`); store route `src/routes/(site)/_store/$lang/collection.$slug.tsx` for old-slug 301 (lookup of old slug needed; new table or column); `seo.functions.ts:192-193` (missing slug → 404).
- Approach: (1) migration adds a `url_slug` or an explicit-rename path, keeps `slug` immutable for other rows; (2) migration records the old slug; (3) store route 301s old slug to new; (4) sitemap, canonical and breadcrumbs follow automatically. Title "Pelas ruas do Porto" is ERP `collections.name` (owner decides new name).
- Risks: break in old links, sitemap still listing old slug for a while (remove it), CMS redirects not reached by store routes (see A3 #30). Data-integrity review required (ERP slug and redirect table).
- Acceptance: old URL returns exactly one 301 to new URL; sitemap, canonical, breadcrumb and hreflang use only the new slug; ERP list shows new name.
- Depends on: D3, D4. Review: `data-integrity-auditor` and `code-reviewer`.

### WP-16 Product URL slugs (L, high risk: later)
- Objective: `/print/<slug>` instead of UUID.
- Files: `src/lib/shared/content/store-paths.ts:169-170`; product resolution `product-ref.ts`; redirect logic already exists (`product.$productId.tsx:49-54`, 301).
- Approach: already has a redirect decision; add slug generation via migration; keep UUID route working.
- Depends on: D5. Do not start before WP-14 is stable.

### WP-17 x-default alignment (S, low risk, decision)
- Objective: one x-default across shop and CMS.
- Files: `seo.ts:160`, `public-page.ts:88-91`, `sitemap.ts:53`.
- Depends on: D8 in the list below (decide default language).

### WP-18 Image alt text and file names (S, investigation first)
- Objective: alt text in the request language; descriptive new file names.
- Files: `src/lib/site/shop/image-source.ts`, `src/components/site/shop/product-gallery.tsx`, `src/components/site/home/hero-section.tsx`.
- Depends on: confirm current alt values in code (audit T24) before changing.

## D. Decisions the owner must take

| # | Decision | Recommended default | Options |
|---|---|---|---|
| D1 | Canonical host | Apex `https://memoriaprint.pt` (code default) | a) apex; b) www |
| D2 | Base URL source | Env `SITE_URL` for shop and CMS `siteUrl` both set to D1 | a) env only; b) CMS setting only |
| D3 | Porto collection URL | `/colecao/porto` with one 301 from `recortes-do-porto` | a) rename; b) keep slug and change title only |
| D4 | Brand term in titles and URLs ("print" vs "poster") | Keep "print" in URLs (`/print/`); use "poster" in titles, H1 descriptor and meta | a) keep; b) change routes to "poster" (large change, not recommended) |
| D5 | Product URL key | Keep UUID until WP-14 is stable, then slugs (WP-16) | a) later slugs; b) slugs now |
| D6 | Market in product links | Drop `?country=` from links; keep stored-market cookie | a) drop; b) keep and accept duplicates |
| D7 | en/es product pages | Launch per language when translation is approved | a) per language; b) all at once |
| D8 | Default language (x-default) | pt-PT (matches store copy, memory) | a) pt; b) en (plan's own suggestion is unclear) |
| D9 | Unavailable product policy | 404/410 after deletion; noindex while sold out (earlier audit) | a) as recommended; b) 404 for all |
| D10 | AI crawler policy | Allow Googlebot, OAI-SearchBot, PerplexityBot; decide others | per bot (earlier audit section 6) |
| D11 | Title suffix | " \| Memoria Print" everywhere | a) pipe; b) middle dot (current CMS) |
| D12 | Brand tagline | One tagline (owner picks from "Arte mural nascida de memórias", "Há memórias à espera de uma parede", or new) | owner choice |
| D13 | Shipping, returns and policy texts | Owner supplies before WP-13 | none (cannot be invented) |
| D14 | Scope: pt-PT only, Brazil collections | pt-PT for now (memory); Fortaleza/Jericoacoara as later collections | owner choice |
| — | VAT / IVA | **Deferred by owner (memory). Not proposed.** | — |

### Decisions taken (owner, 2026-12-20)

- D1 apex host. D2 single source `SITE_URL`. D3 keep the Porto slug `recortes-do-porto` (WP-15 dropped; title and H1 only). D4 "poster" in copy, `/print/` URLs stay. D6 drop `?country=` from links (done, WP-04).
- D7 launch en/es product pages one language at a time. D8 x-default = en (differs from the recommended pt-PT: WP-17 must align shop and CMS to en). D9 sold out: noindex; deleted: 404/410. D10 allow all AI crawlers. D11 separator ` | Memoria Print` everywhere. D12 tagline "Arte mural nascida de memórias". D14 pt-PT only for now.
- Later decisions: en and es product pages launch together (replaces D7 "one at a time"; data checked read-only: all 70 published listings have en/es title, description and slug). Sold-out pages with empty `title.pt` show the art code until the owner fills the Portuguese title in the CMS (no migration). Pagination: `docs/design/seo-pagination-spec.md` (36 per page, 301 to last page when out of range, numbered links, refined results paginated but noindex).
- Still open: D5 (product slugs, later), D13 (shipping and returns texts, owner content).

## Status

- Done: WP-02 (product BreadcrumbList), WP-04 (no `?country=` in links). Review: `docs/auditorias/seo-wp02-wp04-code-review.md`; its medium finding on `productCollection` failure isolation is fixed.
- Not done: browser check of the stored-market first paint and a test for it (needs component test infra, see analytics follow-up).

## E. Conflicts and errors in the plan

1. **Vercel** (Etapa 2): hosting is Cloudflare Workers (nitro `cloudflare-module`). SSR is already on. Remove the Vercel step.
2. **www redirect owner** (Etapa 3): assigned to Claude, but it lives in Cloudflare/DNS, not in the repo. Owner action.
3. **Length limits**: "Modelos" section says titles up to 61 and descriptions up to 118; Etapa 4 acceptance says titles above 60 and descriptions above 155 fail. Pick one (recommend 60/155).
4. **Pattern separators**: plan uses ":" ("Nome: poster de [lugar] \| Memoria Print"); code uses " \| " for shop and " · " for CMS. Align (D11).
5. **Invented facts risk**: the plan's model copy states "papel mate 200 g", "impressos sob encomenda", "26 ilustrações", "A4 por 24,99 €". These are not verified in code and must come from the owner (CLAUDE.md: never invent business facts).
6. **Print vs poster**: the plan recommends "poster" in titles and keywords while the brand, routes and code use "print". That is a brand decision (D4), not an SEO fix.
7. **Product hreflang**: plan says "hreflang completo" for products; the flag and content model must come first (WP-14).
8. **IVA**: plan's step 8 and the international table ask to confirm VAT and customs. Deferred by owner (memory). Remove from this backlog or mark as deferred.
9. **Gelato facts** (32 countries, 95% printed locally, customs): external claims, not verified here. Owner to confirm before publishing.
10. **Plan says the schema is probably client-side**: code says head scripts are server-rendered. Confirm live (CANNOT VERIFY) before any change.
11. **Earlier audit errors corrected** (see A6): T1, T2, T10, T16, T18 are stale or wrong; do not use them for tickets as written.
12. **Sitemap count** "94": data-driven; the number changes with every publish.

## Coverage note

- Not verified (CANNOT VERIFY): all live HTML and HTTP status checks, sitemap count, Cloudflare redirect state, prod slug and product copy values, alt text, catalogue H1, collection batch in HTML, x-default seed value, `catalog-types.ts` stock field.
- Not read in this pass: `product-description.ts`, `showcase-join.ts`, `catalog-view.tsx`, CMS SEO screens, `llms.ts`, `shipping-quote.ts`.
- Handling note: one broad search matched lines from the local environment files (`.env`, `.env.local`). Those values were not used and are not copied here. No `.env*` content belongs in any doc.
