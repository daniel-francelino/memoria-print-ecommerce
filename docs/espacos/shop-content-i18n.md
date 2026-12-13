# Shop content i18n (pt-PT, en, es)

Status: proposal. Open decisions in section 6 are not decided.

## 1. Goal

- Every text a shopper reads in the store can be managed in the CMS, per language (pt, en, es).
- Store register is pt-PT. Portuguese source text stays in the ERP unless overridden in the CMS.
- Keep the shop independent of CMS publish state, as the current shop RPCs are (see gate DI-15, `docs/espacos/ecommerce-decisoes-implementacao.md:34`).
- Out of scope: payment, price and tax logic (no change), legal wording (owner and lawyer own it).

## 2. Current state (verified)

- Shop reads ERP tables live: `shop_catalog` and `shop_product` return `products.name`, `description`, attribute and option names (`supabase/migrations/20270103000100_shop_catalog_public.sql:117-124, 172-173, 189-190`).
- Cart and checkout snapshot use `products.name` (`20270104000100_shop_cart.sql:36`, `20270105000100_shop_checkout.sql:251`). Portuguese only.
- Search matches `p.name` only (`20270103000100_shop_catalog_public.sql:122`).
- CMS already has `{pt,en,es}` jsonb fields checked by `site_is_translatable` (`20261009000800_site_showcase.sql:26`): product listing title, text (300), alt; collection listing description (600) (`:42, :57-62`). Writes need `site.catalog` (`site_save_*_listing`, `:556, :610`).
- Public pages resolve language with `languages.active` and `fallback` (`src/lib/site/public/public.functions.ts:92-94`). `pick()` falls back to requested language, then `pt` (`src/lib/shared/content/public-page.ts:55-56`).
- Shop query keys and server cache keys carry no language (`src/lib/site/shop/catalog-queries.ts:8, 18, 34`).
- Shop UI chrome: `src/lib/site/shop/shop-texts.ts` has pt (`:219`), en (`:445`), es (`:671`). Code-owned.
- Markets carry `locales` (`20270103000100_shop_catalog_public.sql:81`). Since `market-restructure.md`, `locales` = languages with approved legal texts for that country, not the browsing languages.

## 3. Gaps

| Content | Source | CMS translatable | Shop shows it | Gap |
|---|---|---|---|---|
| Product name | ERP `products.name` | No (only listing title) | pt only | Not translatable, not read |
| Product description | ERP, max 2000 (`20261005000300_catalog.sql:243`) | Listing text, max 300 | pt only | Length mismatch, not read |
| Collection name | ERP, max 80 (`20261005000300_catalog.sql:191`) | No | pt only | Not translatable |
| Collection description | ERP, max 600 (`:193`) | Yes | No | Not read by shop |
| Attribute and option labels (size, paper) | `product_attributes`, `product_attribute_options` | No | pt only | Not translatable |
| Collection sub-nav | Published snapshot, plain string (`src/lib/shared/content/render-model.ts:82`) | No | pt | Not per language |
| Search | `p.name` | n/a | pt only | Matches Portuguese only |
| Cache and query keys | `catalog-queries.ts` | n/a | n/a | No language in key |
| Cart and order line names | `products.name` snapshot | n/a | pt | Language rule undecided |
| Shipping label "Frete" | `src/lib/site/shop/checkout.ts:28, 158` | Code | pt only | Hard-coded |
| Header and footer aria labels | `src/components/site/render/layouts.tsx:83, 145, 159` | Code | pt only | Hard-coded |
| UI chrome texts | `shop-texts.ts` | Code | pt, en, es | Decision 4 |
| Dev seed data | `supabase/seeders/dev/004_shop_pilot.sql` | n/a | n/a | No en or es keys |

## 4. Recommended design

- Reuse the `{pt,en,es}` jsonb pattern and `site.catalog`. No new permission. Permissions follow `docs/fundacoes/roles-and-actions.md`.
- Source of truth: ERP holds the Portuguese text. CMS stores optional per-language overrides, `pt` included for pt-PT copy.
- Fallback: requested language, then `pt`, then ERP value. Empty strings never render. (Decision 2.)
- One new migration (new file, never edit old ones):
  - `collections.name` override in jsonb (or a listing field), max 80 per language.
  - Long product description override, max 2000 per language.
  - Labels table for attributes and options. RLS select for `site.view`; writes only through SECURITY DEFINER RPCs guarded by `has_action('site.catalog')`; `version` for optimistic locking; no automatic role grants.
- Shop RPCs (`shop_catalog`, `shop_product`, cart and search) take a validated `p_language`. Language is added to every server cache key and TanStack query key.
- Order lines and emails keep Portuguese names (decision 3). Translate on display only.
- CMS: TranslatableField on product and collection screens; new labels screen under `src/routes/admin/_app/(cms)/site/catalog/`. Reuse `src/components/shared/{ui,admin}`.
- Dev seeder `005` with en and es text. Dev data only; production data is not touched.
- Price, tax, stock and Stripe amounts do not change. Checkout touches names only; code-reviewer review, plus `ecommerce-integrations` for the checkout snapshot.
- Validation: `npm run typecheck`, `npm run lint`, `npm run check:consistency`, `npm run db:types` after migration, `npm run format:check`. No automated tests exist: report what ran, do not claim tests passed.

## 5. Backlog

Priority: P1 now, P2 next, P3 later.

**US-01 (P1) Localized product name and description on the shop.** As a shopper, I see the product in my language.
- Given language en or es with empty override, the page shows the pt (ERP) value.
- Given a CMS override, the shop shows it for that language only.
- Price, currency, stock and variant output match the current output (regression check).

**US-02 (P1) Language in cache and query keys.** As a shopper, I never see another language's cached page.
- Every server cache key and TanStack key (`catalog-queries.ts:8, 18, 34`) includes language.
- Two languages requested in sequence return different content.

**US-03 (P1) Pt-PT register in rules.** As owner, the docs match the store register.
- `AGENTS.md:17` and `.claude/CLAUDE.md:33` say pt-BR. Update to pt-PT for store copy, keep pt-BR for the ERP if decided.
- No contradictory text remains in `docs/`.

**US-04 (P1) Product description overrides.** As content editor, I write the long description in each language.
- Max 2000 characters per language; zod and SQL limits match.
- Save uses optimistic `version`; publish check warns on empty en or es.

**US-05 (P2) Collection name and sub-nav per language.** As shopper, collection names follow my language.
- Name override max 80; sub-nav reads the published value for the requested language.

**US-06 (P2) Attribute and option labels.** As shopper, size and paper labels follow my language.
- Labels table with RLS select for `site.view`; writes through RPC with `site.catalog`.
- Variant picker shows the label in the requested language, falling back to pt.

**US-07 (P2) Search in every language.** As shopper, I find a print by its name in my language.
- Search matches the requested-language name and the pt name.

**US-08 (P2) Localized checkout labels.** As shopper, the shipping line and aria labels match my language.
- Stripe shipping label comes from the checkout language, not the constant `"Frete"` (`checkout.ts:28`).
- Header and footer aria labels come from `shop-texts.ts`.

**US-09 (P2) WhatsApp as support only on public blocks.** As owner, public pages do not push WhatsApp as a purchase channel.
- Decide and align: `blocks.tsx:134, 227` (per-print links), `src/lib/shared/content/blocks.ts:494, 534` (`finalCta`, `catalogCustom`). Owner direction says support-only.

**US-10 (P3) Dev seed with en and es.** As developer, I can test each language locally.
- `supabase/seeders/dev/005_*.sql` adds en and es for products, collections, labels.
- Runs in dev only.

**US-11 (P3) CMS-managed UI chrome.** Only if decision 4 is yes. As owner, I edit button and label text in the CMS with code defaults as fallback.

### Other shop gaps (non-i18n, for the same backlog)

| Pri | Gap | Evidence | Note |
|---|---|---|---|
| P1 | Product images missing from catalog contract | `catalog-types.ts` has no image field; `product-card.tsx:88` shows placeholder | Needs schema change and media link |
| P1 | Withdrawal and returns copy | Not verified in code | Owner and legal sign-off |
| P1 | Tax and VAT treatment | Not modeled | Accountant decision; no rule invented |
| P2 | Price sort is per page | `shop-texts.ts:108` "sorted on this page"; SQL orders by name (`:126`) | Server-side sort |
| P2 | Invalid product returns not 404 | Not verified | Status code and page |
| P2 | Delivery lead-time hidden | `catalog-types.ts:62` manual `leadTimeDays` | Tie to provider quote or keep hidden |
| P3 | No compare-at price | Derived `previousPriceCents` in `catalog-types.ts`, null while the database switch `previous_price_display` is off | See `shop-promotions.md` |

## 6. Open decisions for the owner

1. **Live reads or published snapshot.** Recommended: live reads, as now (shop independent of publish). Alternative: snapshot, consistent with publish, but adds lag.
2. **Fallback chain.** Recommended: language, then pt, then ERP (matches `pick()`). Alternative: language, then `languages.fallback`, then pt.
3. **Names in order lines and emails.** Recommended: pt in the snapshot, translate on display only.
4. **UI chrome texts to CMS.** Recommended: keep in code now; move later if editors need to change UI copy. Keep code defaults as fallback either way.
5. **Market locale vs visitor language.** Markets have `locales`. Superseded by `market-restructure.md`: language is a customer choice independent of country; `locales` only lists languages with approved legal texts.
6. **Who owns pt-PT copy.** Recommended: ERP stays source; CMS pt override allowed for register fixes.
7. **Language variants.** Confirm en (which region) and es (which region). Recommended: en-GB and es-ES, to confirm.

## 7. Risks

- **Stale translations:** pt changes in ERP, en stays old. Mitigation: CMS shows "source changed" flag.
- **Silent mixed-language pages:** missing en or es falls back to pt. Mitigation: publish check lists untranslated items per language.
- **Language leak in cache:** missing key part serves wrong language. Mitigation: US-02 checks.
- **Checkout and Stripe:** name and label changes touch the checkout path. Review required (`ecommerce-integrations`).
- **Legal and tax copy:** not translated or signed off; pt-PT legal review needed before en and es.
- **Dependency on CMS gate:** DI-15 is open; keep the work that depends on it behind the owner's decision.
