# Refactor: the whole site is the store (home > collection > product > bag > checkout > thanks/track)

Audience: product owner, `developer`, `design-review` · Status: proposta (v2)

Direction from the owner: no separate "Loja" section (no `/shop`, no `/pt/shop`). Home, collections and product pages sell; the bag is always at hand in the header; checkout is short. Reference named by the owner: desenio.pt. It could not be read (HTTP 429), so nothing below is claimed about it. Items marked **[ref. geral, não verificada]** are general knowledge of print/poster stores, used as hypotheses to be calibrated with screenshots (Open question 1).

Hard rule: with every market closed (production today) the site stays identical to today (showcase + WhatsApp). Store behavior is data-driven (open or pilot market), never a code switch. UI strings pt-BR; code and docs in English.

Phases: **Phase 1** = presentation only, no contract/data/migration. **Phase 2** = needs contract, data, migration or approval; each item is separate. Checkout is a critical zone: presentation only, no logic change.

## Current state (evidence)

| Region | What it does | Evidence |
|---|---|---|
| Public URLs | CMS pages resolve through the splat route `(site)/$.tsx`, with a language prefix (`/pt`, `/en`, `/es`, `languageInUrl`); paths per language per page (`pathIn`, `withLanguage`). Legacy `/catalog` redirects to the catalog page; a `site.redirects` table (from/to/status) already exists. | `src/routes/(site)/$.tsx`, `lib/shared/content/public-page.ts:153-206`, `link.ts:106-109` |
| Shop routes | `/shop`, `/shop/$productId`, `/shop/cart`, `/shop/checkout`, `/shop/thanks`, `/shop/track`. Outside the language prefix and outside the CMS: no header, footer or nav (CMS chrome renders only inside `RenderPage`). | `src/routes/(site)/shop/*`; `.design-audit/probe/screenshots/*` |
| Header | CMS `header.standard`. "Loja" and the bag link show only when a market is open (`useShopOpen`). Both point to `/shop*`. | `render/layouts.tsx`, `shop/shop-header-links.tsx:5-6,19` |
| Home | CMS blocks (hero, manifesto, paths, `collections`, custom, markets, story, finalCta...). The `collections` block shows colored cards with name + "Quero este print" (WhatsApp). | `home/desktop-1440.png`, `lib/shared/content/blocks.ts:231-495` |
| Catalog page | One CMS page (`catalogHeader` + `catalogCustom`): search, collection chips, grid of showcase cards, each "Quero este print" (WhatsApp) or "Ver na loja" (only on products with an open market). Collections are anchors `#slug` on this single page. | `catalog/desktop-1440.png`, `render/blocks.tsx:51`, `link.ts:136-142` |
| Showcase data | `site_product_listings` (product_id, title/text/alt per language, `image_version_id`, `featured`, `published`, `show_price`, `sort_order`) and `site_collection_listings` (collection_id, cover, description, `featured`, `published`, `sort_order`). Showcase **has images**; the shop catalog does not. | `database.types.ts:7739,8188` |
| Link types | `page`, `anchor`, `collection` (= catalog + `#slug`), `url`, `whatsapp`, `email`. No product, bag or checkout link. | `link.ts:114-164` |
| Shop card / product | Placeholder (`bg-areia` on `areia`, invisible), name, "a partir de". Product: placeholder, radios, number input, add button. No image field in `catalogItemSchema` / `productVariantSchema`. | `product-card.tsx`, `product-placeholder.tsx`, `catalog-types.ts:42-78` |
| Hydration | `/shop` and `/shop/<id>`: server renders `ShopLoading`, client `MarketSelector` (mismatch). | design-review report |
| Bag / checkout | No subtotal, shipping, total or delivery estimate; no withdrawal/made-to-order text before paying; Stripe `cancelUrl` = `/shop/cart` without a flag; thanks is static. | `cart.tsx:17,72`, `checkout-form.tsx:189-239`, `checkout.functions.ts:28,96`, `thanks.tsx:19-36` |
| Economic rule | DI-22: default is quoted by destination (shipping separate at checkout); `flat_zone` (inactive) = shipping included. Client `Cart` has no shipping/total fields. | `docs/espacos/ecommerce-decisoes-implementacao.md:41`, `cart-types.ts:17-24` |
| Gates / API | No `Action.*` on public screens (admin gates apply only to the new CMS editor items, Phase 2). | |

## Problems (ranked)

Broken = fails a guardrail or a basic store expectation. Preference = polish.

1. **Blocker: the store is a detached island.** Shop routes have no header/footer/bag; the home and collections sell nothing (WhatsApp only). The owner's model (whole site is the store) is not met.
2. **Blocker: no withdrawal / made-to-order text before paying; no pre-payment summary** (subtotal, shipping, total, delivery estimate). Guardrail 6.
3. **High: hydration error** on `/shop` and `/shop/<id>` (server/client tree differ). Also makes the first paint a skeleton.
4. **High: no real product images** in the shop contract; placeholder invisible. The showcase already has images (`image_version_id`).
5. **High: failed/expired payment is a silent redirect;** thanks is a dead end.
6. **High: accessibility:** targets under 44 px in bag and selects, native-size radios, `animate-pulse` without `motion-reduce`, contrast of `tinta-suave` unmeasured, 5-6 elements without visible focus and 27 small targets on the home on mobile (home report), 2 px horizontal overflow from an `svg` at 360/390/768 on the home.
7. **Medium:** variant picker is a radio list (raw SKU fallback); skeleton is the wrong shape on bag/checkout/product; bag line shows SKU instead of the chosen option; `key` includes quantity (focus loss).
8. **Preference:** inconsistent container widths; no sort on the collection page; text-link pagination.

## Target information architecture

### Header (all pages, one component)
- Keeps the CMS `header.standard`; changes are data-driven and gated by `useShopOpen`:
  - **Nav by collections:** links to the collections (published `site_collection_listings`, ordered by `sort_order`), plus existing items (Personalizado, A marca, A história). Desktop: top-level items, "Coleções" opens a panel listing collections; mobile: collections inside the existing menu. With markets closed, the menu is exactly today's.
  - **Bag in a drawer:** the bag icon (count badge, `aria-label` "Sacola, N itens") opens a mini-bag drawer (Radix `Sheet`/`Dialog` from `shared/ui`) on every page, including the shop routes: lines with thumbnail (when images exist), name, option, quantity stepper, remove, subtotal (display only), buttons "Ver sacola" and "Ir para o pagamento". Adding to bag opens the drawer (or shows the confirmation inside the button area on small screens; owner preference). Same `use-cart` queries/mutations; no new calls. Focus trap, Esc closes, focus returns to the trigger.
  - **Benefits bar (optional):** thin strip above the header with 2-3 short messages ("Impresso sob encomenda", "Envio para Portugal", ...) editable in the CMS as header content; hidden when empty and when markets are closed. [ref. geral, não verificada]. Copy must be factual (only claims the business can keep); product/finance decision.
- Checkout uses `header.minimal` (logo + bag-free) to reduce exits [ref. geral]: Open question.

### Home
- Existing blocks stay. With an open market, two **new blocks** (Phase 2, CMS schema) join them: `productRow` (title, a chosen set or "featured", quick-add cards, "Ver todos" link) and `collectionGrid` (collection cover + name + link; optionally a row of its products). The current `collections` block keeps working as is and is the fallback when markets are closed or a block is not configured. [ref. geral, não verificada: rows of products with quick add on the home].
- Phase 1 only reuses: the existing `collections` block links to the collection page; no sale UI on the home yet.

### Collection page
- Same CMS catalog page, evolved: one section per collection today (anchors). Target: a page per collection (see URL options) with H1, description, optional cover, **dense grid** (2 cols at 360, 3 at 768, 4 at 1280), **sort** (Destaques, Menor preço, Maior preço, Mais novos; a native or `Select` control, 44 px) and quick-add cards. Filters (size, orientation) only if data exists [ref. geral, não verificada]; start with sort only.
- Showcase search/chips stay while markets are closed.

### Product page (inside the site layout)
- Header and footer present; breadcrumb Home > Coleção > Print. Gallery (main + thumbnails, zoom dialog; ambient/in-room image as a gallery slot when content exists), purchase panel: H1, price (follows variant), **size/frame as button tiles, not a dropdown** (min 44 px, dimension in the label, price per tile, selected = border + check icon), quantity stepper, add button.
- **Shipping/lead info next to the add button:** "Produzido sob encomenda, em cerca de N dias" (existing `leadTimeLabel`) and a shipping line ("Frete calculado no pagamento, antes de você pagar", interim copy). Delivery date range needs provider data (Phase 2).
- Sticky mobile buy bar after the panel leaves view. "Sobre este print" `details` (paper, lead time, withdrawal pointer) only with existing data.

### Bag and checkout (short routes, inside the chrome)
- Bag: full page for review, same chrome (header with drawer disabled on this page to avoid duplicating). 2 cols desktop with sticky summary card; mobile lines then summary. **Guest highlighted:** primary "Continuar como convidado"; no account UI.
- Checkout: header minimal + footer minimal; two `fieldset`s ("Seus dados", "Entrega"), sticky order summary (collapsible on mobile with the total in the `summary` row), always-visible "Antes de pagar" block (made-to-order, withdrawal, terms checkbox as is), "Você será levado ao ambiente seguro da Stripe". **Total estimated early** (Baymard): subtotal from `lineCents`, shipping/total by interim copy until S2.
- Same states as v1 (loading shape per screen, empty, error with retry, unavailable line, payment notices).
- Thanks/track: inside chrome; thanks keeps "Estamos confirmando o seu pagamento" (webhook is the truth); timeline component; "Acompanhar um pedido" primary.

### Card (home rows, collection grid, related items)
- Image 4:5 `object-cover`, 1 px `border-borda`; name (Playfair); price "a partir de" (display only); **one primary action "Adicionar à sacola"**; WhatsApp is a secondary text link ("Falar sobre este print"), never competing as a second button. Product with several variants: the action reads "Escolher tamanho" and goes to the product page (no blind quick add); a single-variant product adds directly. Quick add shows `role="status"` feedback and opens the drawer. Unavailable: "Indisponível" + icon, action disabled with the reason.
- Closed market: card is exactly today's showcase card (WhatsApp "Quero este print"); no price shown unless `show_price` (as today).

### Data source for products on home/collections
- **Editorial** (what is shown, order, image, text, collection membership) = CMS showcase (`site_product_listings`, `site_collection_listings`: already per language, `published`, `featured`, `sort_order`, `show_price`, `image_version_id`).
- **Commercial** (price, variants, availability, lead time, market) = shop catalog per market (existing `catalog`/`product` read functions), joined by `product_id`.
- A card is "buyable" only if both exist: published listing and an open market with available variant. Otherwise it degrades to showcase + WhatsApp. This makes closed markets a no-op.
- Join happens server-side in one read for the page (avoids N requests and the hydration mismatch); prices from the client are display only.
- Editor (Phase 2): in the new blocks the editor picks "featured", a collection, or a manual list of products from the existing listings; no duplicate product data in blocks. Image shown is the listing image until the shop contract carries its own (S1).

## URL options (not decided; recommendation at the end)

Today: shop under `/shop/*` without language; CMS pages under `/<lang>/<path>`.

| Option | Shape | Pros | Cons |
|---|---|---|---|
| A. Language prefix, CMS-owned paths | `/pt/colecoes/<slug>`, `/pt/print/<slug>` (or `/pt/<collection>/<product>`), cart `/pt/sacola`, checkout `/pt/pagamento` | Consistent with the whole site; translated, brand-friendly, SEO-clean; chrome comes free; hreflang alternates reuse `publicHead` | Biggest change: product/collection routes need slug fields and per-language paths (schema), new route types in the router before the splat; checkout/thanks/track under language prefix must keep Stripe URLs and e-mail links valid |
| B. Language prefix for catalog; short unprefixed transactional routes | Products/collections as A; `/sacola`, `/pagamento`, `/obrigado`, `/acompanhar` language-less (language kept in a cookie/search param) | Short stable URLs for e-mails and Stripe; transactional pages are `noindex` anyway so SEO needs no prefix; fewer schema changes | Two URL conventions; language handling for transactional pages needs a rule |
| C. Minimal: keep `/shop/*` paths, put them inside the chrome | Same URLs, no section label in the UI | Smallest risk, no redirects, Phase 1 deliverable now | URLs still say "shop" (the owner asked to drop it); no language prefix, so hreflang and consistency stay broken |
| D. Flat short routes, no language | `/p/<slug>`, `/c/<slug>`, `/sacola` | Short, easy to share | Not localized, ignores the existing prefix, weaker SEO; conflicts with the `s`, `o` reserved prefixes style |

**Recommendation: B** (A for catalog and product, short transactional routes), delivered in two moves: C first (Phase 1, inside the chrome, URLs unchanged, no risk), then B in Phase 2 with redirects. Product decision stays with the owner.

Impacts common to A/B/D:
- **Redirects:** `/shop` > collections index; `/shop/<id>` > new product URL (301); `/shop/cart|checkout|thanks|track` > new short routes (301). Reuse `site.redirects` for static ones; product redirects need an id>slug lookup. Keep `/shop/thanks` and `/shop/cart` working until Stripe `success`/`cancelUrl` (`checkout.functions.ts:27-28`, `custom-link.functions.ts:15`) and e-mail templates (`email/templates.ts:141-142` waitlist links) are updated; sessions already created hold the old URLs, so the redirects must stay for the session lifetime at least. Update `SHOP_PATH` in `shop/seo.ts` and sitemap (shop products currently outside the CMS sitemap).
- **SEO:** canonical per product/collection, hreflang across languages, product structured data (`seo-specialist`), `noindex` stays on bag/checkout/thanks/track.
- **CMS:** new link types `product` and `bag` (and `collection` pointing to the new page instead of `#slug`; keep `#slug` working), new blocks `productRow` and `collectionGrid`, slug/path fields per language on collections and products, benefits-bar content. All are schema changes (`link.ts`, `blocks.ts`, migrations, `check:consistency`): separate items below.

## Preserved behavior

- No change to server functions: `addToCart`, cart queries/mutations, `getCurrentTerms`, `startCheckout`, tracking, waitlist keep signatures and call order. Joined reads (S6) are new read functions, not edits.
- Checkout: `attemptId` idempotency, `checkoutStartSchema`, terms acceptance, redirect only to `https://checkout.stripe.com`, server-side price/shipping/tax authority. Payment truth = webhook; thanks never says "pago".
- Closed markets: header, home, catalog, cards, WhatsApp identical to today; `useShopOpen` still gates everything shop-related; no request to the shop catalog when closed.
- `CART_MAX_QUANTITY`, unavailable blocking, `noindex` on transactional routes, SEO head on catalog/product.
- No `Action.*` gate changes. New CMS editor controls (Phase 2) reuse the existing CMS publishing gates; no new action unless approved.

## Steps

### Phase 1: presentation only (no contract, data or migration)
1. **Fix hydration** on `/shop` and `/shop/<id>` (same tree on server and client; selector gated after mount or rendered with the same fallback). Risk: low. Accept: no hydration warning in console on both routes; no layout jump.
2. **Site chrome on shop routes** (`ShopShell`: reuse `layoutFor`/`LayoutView`, `main` container `max-w-6xl`). Risk: medium. Accept: header with logo, "Loja", bag count, and footer on all six routes at 360-1920; home pixel-identical with markets closed; checkout uses `header.minimal`.
3. **Shared states and a11y:** loading variants per screen, `motion-reduce:animate-none`, `ShopError` with icon, 44 px targets, one link style, framed placeholder (`bg-areia-clara` + border). Fix the 2 px `svg` overflow and focus-less elements on the home. Risk: low. Accept: no horizontal scroll at 360/390/768; contrast >= 4.5:1; visible focus.
4. **Mini-bag drawer** in the header (same `use-cart`). Risk: medium. Accept: opens from any page, count updates after add, focus trap and return, Esc, keyboard-only; hidden with markets closed.
5. **Header collections menu** using the already-published collection listings. Risk: low-medium. Accept: markets closed = identical menu; open = collections reachable at 360 and desktop, no overflow.
6. **Bag page and `OrderSummary`:** lines, stepper, subtotal = sum of `lineCents`, interim shipping copy, guest button, confirm on clear. Risk: medium. Accept: same mutations; no focus loss; checkout disabled with reason when a line is unavailable.
7. **Checkout layout + "Antes de pagar" block:** grouping, summary, visible made-to-order/withdrawal position (wording from terms/owner). Risk: medium-high (critical zone, layout only). Accept: `buildInput` payload and `attemptId` identical; texts visible without interaction; 360 safe.
8. **Product page (inside chrome):** tiles, stepper, shipping/lead info by the button, post-add confirmation, sticky mobile bar, gallery component with 0/1/many images. Risk: medium. Accept: `onAdd(variantId, quantity)` unchanged; no raw SKU; price follows variant.
9. **Collection grid polish and sort** over the data the page already has (client sort by price when open). Risk: low. Accept: 2/3/4 columns; sort keeps the page stable; closed market unchanged.
10. **Payment-notice, timeline components** ready for thanks/track (static variants). Risk: low. Accept: no "pago" wording; track flow unchanged.

Order: 1-3 first; 4-5 and 9 parallel after 2; 6 > 7; 8 after 3.

### Phase 2: contract/data/migration; each needs approval
- **S1 Product images** in `catalogItemSchema`/`shopProductSchema` (join with `site_product_listings.image_version_id`, or media URL in the shop read). Read-only. Unblocks real cards, drawer thumbnails, gallery.
- **S2 Cart data:** `leadTimeDays`, option labels, shipping mode and amount in the cart read. Shipping amount is critical zone (`ecommerce-integrations` + `financial-auditor`).
- **S3 Payment return:** distinguish cancel/expired (flag or session state) and read order status by session for thanks. Critical (webhook truth).
- **S4 Terms content:** short withdrawal and made-to-order text as terms-version fields.
- **S5 Stripe-hosted branding/locale** (outside UI code).
- **S6 Joined read** (showcase + market catalog by `product_id`) for home/collection pages. Read-only; the join must never leak unpublished listings.
- **S7 CMS schema:** blocks `productRow`, `collectionGrid`; link types `product`, `bag`; slugs/paths per language for products and collections; benefits-bar content; `check:consistency` and CMS preview. Migrations + editor UI in `/admin/site` (CMS gates).
- **S8 URL move (option B/A):** new routes, redirects from `/shop/*`, update Stripe `success/cancel` URLs, e-mail links, sitemap and structured data. Critical for Stripe URLs; keep old routes alive during the transition.
- **S9 Collection page per collection** (instead of anchors on one page), with sort/filter data.

## Verification

design-review at 360, 390, 768, 1024, 1440, 1920 on `http://localhost:8081`: home (markets closed = baseline; pilot PT = header menu, drawer, quick-add rows once S7), collection, product, bag (empty/1/3 lines/unavailable), checkout (empty, field errors, terms error), thanks, track. Checks: horizontal overflow at 360, focus order and visible focus, 44 px targets, contrast, reduced motion, keyboard-only add > drawer > checkout up to the Stripe redirect (no live payment), screen-reader names for tiles, stepper, drawer, gallery; hydration warnings in console.
Static: `npm run typecheck`, `npm run lint`, `npm run format:check`, plus `npm run check:consistency` for S7. Existing tests (`checkout.test.ts`, `tracking.test.ts`, `seo.test.ts`, `waitlist.test.ts`) unchanged. New unit tests only for pure helpers (subtotal, variant grouping, buyable join).

## Owner decisions (2026-12-01)

- WhatsApp is support only. Custom print requests through WhatsApp are not possible; custom prints are a later phase.
- Nothing is published: no redirects needed.
- The primary card action is "add to bag".
- Multilingual UI (pt, en, es); the Portuguese register is pt-PT (Portugal), not pt-BR.
- Card reference (owner screenshot): the quick-add button is overlaid on the image, the title is serif, the price line reads "A partir de X €" in the brand red, with the old price struck through when there is one.
- Approved to start the refactor from this document (Phase 1 first; Phase 2 items still need separate approval).

## Open questions

1. Can the owner send screenshots of Desenio (or another store they admire) so the layout can be calibrated? The site could not be read; the references above are unverified hypotheses.
2. Language register: pt-BR (project rule) vs pt-PT on the PT market showcase and shop copy ("sacola"/"carrinho", "frete"/"portes").
3. One primary "comprar" action per card with WhatsApp as a secondary link: confirm; and the exact verb ("Adicionar à sacola" vs. brand wording that avoids "compre").
4. Trilingual labels ("Loja", "Sacola", cart, checkout, notices): translate via the CMS per language now, or keep pt until the shop is localized?
5. URL option (A, B, C or D above) and whether product URLs carry the collection.
6. Withdrawal and made-to-order wording, where the legal text lives (terms-version field vs static), and whether withdrawal applies to made-to-order prints in PT (owner/lawyer).
7. Payment failure copy: may we say "nenhum valor foi cobrado"? (finance/Stripe behavior).
8. Show shipping in the bag (S2) or keep "calculado no próximo passo" until after launch? "Frete incluído" only valid if `flat_zone` is activated.
9. Benefits bar: which messages are true and wanted? Drawer opens after add, or inline confirmation only? Sticky mobile buy bar now or later?
10. Images: who supplies photos, in-room mockups, paper/finish text; is frame a variant or out of scope; delivery date range needs provider quote.
11. Guest checkout label and accounts out of scope (confirm); checkout header minimal vs full.
12. Currency/locale display (`formatMoney`) before more markets open.

Answered by the owner (removed): the store is integrated into the site; no `/shop` or `/pt/shop` section.
