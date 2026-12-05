# Refactor: public homepage as a store front

Audience: owner, then `developer` · Status: proposta · Scope: plan only, no code touched.
Related: `docs/design/ecommerce-flow-refactor.md` (Home, Card), `docs/espacos/shop-content-i18n.md`.

## 0. Decision needed first (conflict, not resolved here)

The earlier hard rule (`ecommerce-flow-refactor.md:7`): with every market closed, the site stays identical to today (showcase + WhatsApp). A store-focused home contradicts it. Two more facts sharpen the conflict:
- Today's home sells through WhatsApp: `collections` block "Quero este print" (`render/blocks.tsx:229-231`), `paths` and `finalCta` push custom requests. Owner direction (WhatsApp = support only, `shop-content-i18n.md` US-09) already contradicts the "identical to today" rule for these blocks.
- Store blocks `productRow` / `collectionGrid` already hide themselves when no market is open (`useOpenListing` returns null, `product-row-block.tsx:19`, `collection-grid-block.tsx:10`). The old blocks do not hide when a market opens. So one composition cannot serve both states without a visibility control.

| Option | Closed market (today in production) | Open market | Needs | Risk |
|---|---|---|---|---|
| a. Redesign only when a market is open | Today's home, untouched (WhatsApp purchase links stay unless owner removes them) | New home | Per-block visibility condition `showWhen: always / marketOpen / marketClosed` on page placement (**schema change, needs approval**) | Two compositions to maintain; closed visitors see no store intent; WhatsApp-as-sale lingers |
| b. Redesign always, with a non-buying "em breve" state | New home; prices, bag and quick add hidden; CTAs lead to the catalogue page and the existing waitlist | New home, same layout plus buy actions | Same visibility condition for a few blocks (hero CTA label, notice) **or** blocks that self-adapt to market state (code only) | Breaks the old hard rule; real products shown but not buyable can read as broken unless the state is explicit |

**Recommendation: (a) until the first market opens, then switch to (b)'s single composition** (drop the closed-only blocks). It honors the old rule, lets the owner preview the new home, and ships with no regression. Build the new composition now behind the visibility condition. If the owner wants the brand to already read as a store before launch, take (b).

## 1. Current state (evidence)

| Item | Finding | Evidence |
|---|---|---|
| Home blocks | hero, manifesto, paths, collections, custom, markets, values, story, quote, finalCta, plus new productRow and collectionGrid. Blocks are now free entities placed per page (`site_blocks` + `site_page_blocks`), no per-page type list | `blocks.ts:229-548`, `20261014000100_cms_dynamic.sql:144-160` |
| Store blocks | `productRow` (title, up to 8 manual products or featured, "ver todos" link, `ProductCard` quick add), `collectionGrid` (published collections that have a buyable product, cover 4:5, name, real `<a>` to `collectionPath`). Both render null when closed or empty | `product-row-block.tsx`, `collection-grid-block.tsx` |
| Hero | One H1-capable title in 3 fields, 2 CTAs (links), collage from chosen images or showcase pool | `blocks.ts:231-269`, `render/blocks.tsx:202-215` |
| Custom prints | `paths.custom`, `custom` (required CTA text min 1), `finalCta.ctaCustom` (required), `catalogCustom`, `customRequestForm` are all request flows | `blocks.ts:285-320, 384-431, 531-548, 571-585, 747-770` |
| Header | `header.standard` has a benefits bar (3 optional messages, only with open store), collections nav and bag link gated by `useShopOpen` | `blocks.ts:845-854`, `shop-header-links.tsx:24,81`, `shop-collections-nav.tsx:11` |
| Waitlist | Exists for closed **countries**: email + country + locale + consent, shown in `MarketSelector`. No topic or product field, so it cannot mean "avise-me about custom prints" | `waitlist-form.tsx`, `waitlist-types.ts:76-82`, `market-selector.tsx:108` |
| JSON-LD | Product builder only (`buildProductJsonLd`); no Organization, WebSite or ItemList | `seo.ts:124` |
| Screenshots | `.design-audit/probe/screenshots/home/*` not present; no visual evidence used. Drawer and card internals not re-read, taken from the flow doc | n/a |

## 2. Problems

| Sev | Problem | Note |
|---|---|---|
| Blocker | Home sells nothing: no product, price or add-to-bag above the fold; primary CTAs are brand-oriented | Owner direction |
| Blocker | Custom block and `finalCta` / `paths` imply a request flow that does not exist (owner: cannot order now) | Misleads visitors; wording and links must change |
| Blocker (verify) | `20270201000200_store_blocks.sql` drops `site_blocks_type_check` and uses `page_key`, but the later `20261014000100_cms_dynamic.sql` recreated `site_blocks` without `page_key` or a type check. Migration likely fails or is obsolete. Not checked against a DB | For `developer` |
| High | `finalCta` has two required buttons, one for custom: cannot be reused | Replace with `invite` |
| High | Store blocks may be client-only (`useOpenListing`); crawlers may not see product and collection links | Verify SSR/prefetch |
| Medium | Home is long (11 blocks, story-heavy); sale intent diluted | Condense |
| Preference | Hero collage vs product photography | Keep collage if it shows real catalogue prints |

## 3. Target section order (open market)

| # | Section | Block | Status | Notes |
|---|---|---|---|---|
| 1 | Hero: H1, one-line promise, primary CTA "Ver os prints" to the collection list, secondary text link "Prints personalizados" to the informative block (anchor) | `hero` | Reworded, reordered | Secondary CTA must not point to WhatsApp or a form. Collage stays |
| 2 | Benefits strip (made to order, lead time, shipping calculated at checkout) | `header.standard` benefit1-3 | Reworded | Only facts the business keeps; empty = hidden |
| 3 | Featured collections | `collectionGrid` | Reused | 2 cols at 360, 3 at 768, 4 at 1280 |
| 4 | Featured prints with quick add | `productRow` #1 | Reused | Chosen products or "featured" |
| 5 | Novidades or Mais procurados | `productRow` #2 (manual list) | Reused, second instance | "Mais vendidos" is **data we cannot compute today**: manual list only. Automatic sorting = schema/query change, needs approval |
| 6 | How it works (3 steps) | `cardsGrid`, 3 columns, no images | Reused | Escolha, Produzimos sob encomenda, Chega a sua casa. Lead-time number only if true |
| 7 | Custom prints, informative | `imageText` (no button) | Reused | No CTA, no form, no WhatsApp. Optional note "Ainda não é possível encomendar" |
| 8 | Brand story, condensed | `story` (1-2 paragraphs) | Kept, trimmed | Move values/manifesto to the brand page |
| 9 | Support and FAQ | `faq` + `contactBlock` (WhatsApp as help) | Reused | Questions: lead time, shipping, payments, returns, custom status |
| 10 | Final invitation | `invite` to the collections | Replaces `finalCta` | Required link points to collection list |

| Removed from home (open state) | Why |
|---|---|
| `manifesto`, `values`, `quote`, `markets`, `paths`, `collections` (WhatsApp cards), `custom`, `finalCta` | Brand showcase or request flow. Keep on brand page or hide via visibility. `markets`/`fairs` may live on a fairs page |

Closed state, option (a): today's composition (blocks 1-2 reworded per owner on WhatsApp). Option (b): blocks 3-5 hidden by themselves; hero CTA goes to the catalogue page, plus waitlist notice (section 6).

## 4. New blocks / fields (all need approval)

| Item | Why | Schema change | Alternative without change |
|---|---|---|---|
| `showWhen` on page placement (`always / marketOpen / marketClosed`) | Option (a) | Yes: `site_page_blocks` or `appearance`, SQL + `blocks.ts` + `check:consistency` | Two copies of the home are not possible (system page) |
| Automatic "mais vendidos / novidades" source on `productRow` | Best sellers | Yes: `source` choice field + query | Manual product list |
| "Avise-me" for custom prints | Optional | Yes: waitlist has no topic. New `topic` column and consent text | Informative block only (recommended) |
| `hero` with optional "closed" CTA label | Option (b) | Optional text field | Reuse market-state hook in component |
| Organization / WebSite / ItemList JSON-LD | SEO | No DB; code in `seo.ts` | n/a |
| Fix or replace `20270201000200_store_blocks.sql` | See problems | New migration (never edit old) | n/a |

No new component is needed for sections 6 to 10 (cardsGrid, imageText, faq, contactBlock, invite exist).

## 5. Copy guidance (CMS text, `{pt,en,es}`; pt field holds pt-PT)

Tone: evocar, conectar, convidar. Avoid "compre", "promoção", "exclusivo". No urgency, no discount language, no invented claims (reviews, free shipping, delivery days) unless true. WhatsApp only as "Fale connosco".

| Slot | pt-PT | en | es |
|---|---|---|---|
| Hero eyebrow | Prints que guardam memórias | Prints that keep memories | Prints que guardan recuerdos |
| Hero primary | Descobrir os prints | Explore the prints | Descubrir los prints |
| Hero secondary | Prints personalizados | Custom prints | Prints personalizados |
| Collections heading | Entre numa coleção | Step into a collection | Entra en una colección |
| Row heading | Para levar para casa | To take home | Para llevar a casa |
| Card action | Adicionar à sacola (several variants: Escolher tamanho) | Add to bag (Choose size) | Añadir a la bolsa (Elegir tamaño) |
| How it works | Escolhe o print. Imprimimos sob encomenda. Chega a tua casa. | Pick a print. We print it to order. It arrives at your door. | Elige un print. Lo imprimimos bajo pedido. Llega a tu casa. |
| Custom block | Também vamos fazer prints a partir da tua memória. Ainda não é possível encomendar; quando abrir, contamos aqui. | We will also make prints from your own memory. Orders are not open yet; we will say so here when they are. | También haremos prints de tu recuerdo. Aún no se puede pedir; lo contaremos aquí cuando se abra. |
| Final invitation | Encontra o teu print | Find your print | Encuentra tu print |
| "Em breve" (option b) | Abrimos em breve no teu país | Opening soon in your country | Abrimos pronto en tu país |

Register notes: pt-PT uses "tu/o seu" consistently (pick one with owner; text above is a draft). Existing admin labels are pt-BR; only visitor-facing content is pt-PT. Native review needed for en and es (en-GB and es-ES assumed, per `shop-content-i18n.md` decision 7).

## 6. Layout and states (mobile first)

| Viewport | Layout |
|---|---|
| 360 | Single column hero (image below text), CTA full width, min 44 px. Product and collection grids 2 cols, `gap-4`, names wrap to 2 lines, price under name. Quick add button full card width. No horizontal scroll (home had 2 px overflow from an svg per the flow doc; recheck) |
| 390 | Same; more room for card text |
| 768 | Hero 2 cols; grids 3 cols; how-it-works 3 cols |
| 1280 | `max-w-6xl`; grids 4 cols; hero collage right |

| State | Behavior |
|---|---|
| Loading | Store blocks reserve grid height (skeleton with `motion-reduce:animate-none`) to avoid layout shift |
| Open market | Sections 1-10; prices display only (server recalculates at checkout) |
| Closed market | Option (a): today. Option (b): store rows hidden, hero CTA to catalogue, notice with waitlist link, no price or bag |
| Empty (no buyable item) | Store blocks return null (already); home must still read well without them |
| Error | Block fails silent to null; never a raw error on the home |
| Unavailable item | "Indisponível" with icon, action disabled with reason (card spec in flow doc) |

## 7. Accessibility

| Rule | Application |
|---|---|
| One H1 (hero), one H2 per section, `h3` in cards | Keep order; no skipped levels |
| Targets at least 44 px | Cards, "ver todos" (`min-h-11` exists), CTAs |
| Focus visible | Collection links already have ring; verify card actions and hero |
| State not by color | Unavailable and added states use icon plus text; quick add feedback `role="status"` |
| Collection cover `alt=""` with visible name | Correct, keep |
| Reduced motion | Skeletons and any collage animation respect `prefers-reduced-motion` |
| Contrast | `text-azul` for eyebrows (`font-hand`) must reach 4.5:1 on `areia`; measure, otherwise use `tinta` |
| Anchors | Hero secondary CTA moves focus to the custom block heading |

## 8. SEO and GEO

| Hook | Plan |
|---|---|
| H1 | Hero title carries the brand and the product term (e.g. "Prints autorais para a sua casa"), per language |
| Title and description | Page SEO fields per language; mention "prints", "sob encomenda", market where true |
| Internal links | `collectionGrid` real anchors to collection pages; product cards link to products; "ver todos" to the collection list. Must be in server HTML (verify SSR) |
| Structured data | Organization + WebSite (no SearchAction until search exists); `ItemList` of featured products only for the open market; Product stays on product pages. No price in JSON-LD for closed markets |
| hreflang and canonical | Reuse `publicHead` and `buildHreflangLinks`; no change |
| GEO (answer engines) | Short factual FAQ (made to order, shipping, custom status) as plain text, consistent with product pages; no claims beyond what is true |

## 9. Preserved behavior

| Item | Rule |
|---|---|
| Prices and totals | Client display only, server authoritative |
| Gates | No `Action.*` on public pages; CMS editing keeps `site.*` gates. New CMS fields use existing `site.pages` or similar; no new permission or auto-grant |
| Checkout, cart, webhooks | Untouched |
| WhatsApp | Support only; no purchase or custom intake |
| Custom requests | No flow. `customRequestForm` and `catalogCustom` must not be placed on public pages |

## 10. Steps

| Step | Scope | Files (indicative) | Risk | Acceptance |
|---|---|---|---|---|
| 1 | Owner decision on option a or b and open questions | n/a | none | Written answer |
| 2 | Verify and fix the `store_blocks` migration | new migration, `blocks.ts` | High (DB) | Applies on local stack; blocks placeable on home |
| 3 | Content-only recomposition of the home in CMS (open-state composition) using existing blocks | CMS data / dev seed | Low | Order matches section 3, no request CTA anywhere |
| 4 | Reword hero, benefits strip, custom block, FAQ in pt-PT, en, es | CMS content | Low | Copy per section 5, no banned words |
| 5 | `showWhen` visibility (if option a) | SQL, `blocks.ts`, render, editor | Medium (schema, approval) | Closed market renders today's home exactly; open renders new |
| 6 | Skeletons, SSR of store blocks, layout at 4 viewports | store block components | Medium | No CLS, links in server HTML |
| 7 | JSON-LD Organization, WebSite, ItemList | `seo.ts`, `seo.functions.ts` | Low | Valid in a structured data check |
| 8 | Optional: automatic best sellers, custom waitlist | schema | Medium, approval | Only if owner approves |

## 11. Verification

| Check | How |
|---|---|
| Viewports 360, 390, 768, 1280 | `design-review`: no overflow, targets 44 px, focus, reduced motion |
| States | Closed market, open market, empty collection, unavailable product, three languages |
| Static | `npm run typecheck`, `lint`, `check:consistency`, `format:check`, `db:types` after migration |
| Content | No "compre / promoção / exclusivo"; no WhatsApp as purchase; no custom request entry point |
| No automated tests exist; report only what ran |

## 12. Acceptance criteria

1. Above the fold at 360 and 1280: H1, one promise line, one primary shop CTA.
2. Open market: at least one product row with working quick add and one collection grid.
3. Custom prints are explained, with no button, form or WhatsApp request.
4. Closed market follows the owner's chosen option exactly.
5. All copy exists in pt, en, es; no mixed language fallback visible.
6. Zero banned words; no unverified claim.
7. Product and collection links present in server-rendered HTML.

## 13. Risks

| Risk | Mitigation |
|---|---|
| Closed-market regression | Option (a) with visibility test, or explicit owner approval of (b) |
| Claims not kept (shipping, lead time) | Owner confirms each fact before it goes live |
| Empty or sparse catalogue looks thin | Hide rows below a minimum count (owner sets) |
| Hydration mismatch on store blocks | Server-side data, skeleton of fixed height |
| Translation gaps (en, es) | Publish check lists untranslated fields |
| Legal copy (withdrawal, returns) | Stays on checkout and legal pages; owner and lawyer sign-off |
| Stale migration | Step 2 before anything else |

## 14. Open questions for the owner

1. Option a or b for the closed market (and is the old "identical to today" rule retired)?
2. Do WhatsApp "Quero este print" links stay on the closed home, or does support-only apply now?
3. Which facts can the benefits strip and "how it works" state (lead time in days, shipping destinations, shipping cost rule)?
4. Best sellers: manual list for now, or invest in an automatic source?
5. Custom prints: informative only, or also a waitlist for custom (needs a topic field and consent text)? Any expected date to state?
6. Tone of address in pt-PT: "tu" or "você/o seu"?
7. Is the hero collage (catalogue prints) kept, or should it become a single product photograph?
8. Minimum products per row before the row is shown?
9. Home story and brand values: move to a brand page (confirm it exists or is wanted)?

## Owner decision (2026-12-01): supersedes the closed-market rule

- The new e-commerce home is always shown. There is always an open market, so no "closed market keeps today's home" variant and no "em breve" state; option a/b above are resolved.
- Non-deliverable destinations are not signaled on the home or product pages. The customer finds out at checkout, when the delivery address is entered and the country/region is not served.
- Consequences: the per-block `showWhen` visibility field is not needed; checkout must show a clear, kind "we cannot deliver to this address yet" message (server-validated, critical zone: no price/shipping logic change, only the unsupported-destination handling and copy); the waitlist stays reachable from that message if the existing flow supports it (verify).
