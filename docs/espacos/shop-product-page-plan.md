# Shop product page: implementation plan

Status: proposal. No dates committed. Scope source: `docs/espacos/shop-product-page-backlog.md` (5 ideas, not approved). Owner decides scope and order. Items 2 and 3 are privacy-gated.

## 1. Evidence

Verified in code and migrations (E), or hypothesis (H).

| # | Topic | Evidence | Type |
|---|---|---|---|
| 1 | Product page route | `src/routes/(site)/_store/$lang/product.$productId.tsx` | E |
| 2 | Page UI | `src/components/site/shop/product-detail.tsx`: title, FavoriteButton, price, description, VariantPicker, quantity, add to bag. No details, size guide, reviews or modal | E |
| 3 | Product read contract | `shopProductSchema`, `src/lib/site/shop/catalog-types.ts:126-142`: name, slug, description, richDescription, images, variants (sku, price, leadTimeDays, options). No paper, gsm, thickness or product type | E |
| 4 | ERP attributes | Per category and generic: `product_attributes`, `product_attribute_options` (`supabase/migrations/20261005000300_catalog.sql:100-127`). Per product usage: `20261005000400_product_attributes.sql`. Locked once variants exist | E |
| 5 | Paper and weight names | POD mapping uses attribute names `Tamanho`, `Gramatura`, `PaperFormat`, `PaperType` (`src/lib/erp/pod/option-mapping.ts:4-10`). Variant label reads attribute `Papel` (`variant-short-label.test.ts:8`) | E |
| 6 | Thickness | No match in `src`, `supabase/migrations`, `docs` (paper/gsm/espessura grep) | E |
| 7 | Paper per product | Paper may already be a variant option for some categories, depending on ERP setup | H |
| 8 | Favorites today | `customer_favorites` (`20270202001000_customer_favorites.sql`): per account, RLS on, no grants to anon, authenticated or service_role. Access only through security definer functions (set, ids, list), per-account limit. Heart shown to signed-in users only (`favorite-button.tsx`) | E |
| 9 | Favorite count | No aggregate function or UI found | E |
| 10 | Migration applied? | Header comment says "nothing executed against a database yet". Applied state in dev or prod not verified | E (gap) |
| 11 | Reviews | No table, migration, route or component found | E |
| 12 | Modal primitives | `src/components/shared/ui/dialog.tsx`, `sheet.tsx`, `collapsible.tsx`, `accordion.tsx` | E |
| 13 | Structured data | Product JSON-LD with `AggregateOffer` (`src/lib/site/shop/seo.ts:246`). No `aggregateRating` | E |
| 14 | Images | Backlog says images are missing from the catalog contract (P1). `catalog-types.ts` has `image` and `images` (`ShopImage`). Backlog gap looks stale | E (verify) |
| 15 | Shop UI copy | `src/lib/site/shop/shop-texts.ts` has pt, en, es. CMS per-language catalog content is a proposal (`shop-content-i18n.md`), not built | E |
| 16 | Wall mockups | Open in `docs/design/ecommerce-flow-refactor.md:158` | E |

## 2. Recommended order

| Order | Item | Value | Effort | Risk | Rationale |
|---|---|---|---|---|---|
| A1 | 4. Details block | High | M (data model decision) | Medium | Core product info. Decide the data model first. Item 5 sits under it |
| A2 | 5. Learn more modal | Low-medium | S | Low | Reuses `dialog.tsx`. Copy only |
| A3 | 1. Size guide | Medium | M (size dimensions, visual) | Low | No customer data. Needs dimension data |
| B | 3. Favorite count | Medium | M | Medium-high (privacy) | Aggregate only. Gated by owner and security-analyst |
| C | 2. Reviews | High | L | High (personal data, moderation) | New tables, moderation, photos, rules. Last |

Rule: no phase starts until its owner decisions (section 6) are recorded.

## 3. Phases (no dates)

| Phase | Scope | Exit criteria |
|---|---|---|
| 0. Decide | Owner answers section 6 items 1-2, 5-6 first; privacy items 3-4 before phase B and C | Decisions recorded by owner in the backlog doc |
| 1. Content and UI | A1, A2, A3 | Shopper sees new blocks in pt-PT, en, es (fallback pt). Price, variant and cart output unchanged |
| 2. Count | B | security-analyst sign-off; threshold and cache live in dev |
| 3. Reviews | C | security-analyst and data-integrity review; moderation tested in dev; review and privacy copy approved by owner and lawyer |

Validation per `AGENTS.md` and `.claude/CLAUDE.md`: `npm run typecheck`, `npm run lint`, `npm run check:consistency` (SQL), `npm run db:types` (after migration), `npm run format:check`. No automated test suite exists: report only what ran. No build.

## 4. Per item

### 4. Product details block (phase 1, first)

- User story: As a shopper, I see product type, paper, weight and thickness so I can compare prints before buying.
- Acceptance criteria:
  1. Each value comes from structured product data, never from description text.
  2. Missing value rule is applied as the owner decides (recommended: hide the row, no placeholder).
  3. ERP change shows on the page after the normal live read; price and variant output unchanged.
  4. Labels come from shop texts per language; values use ERP text (pt) until content i18n is built.
  5. Block placement does not change the add-to-bag flow on mobile (sticky bar).
- Data and UI options (choose one, owner and architect):
  - A. Category attributes flagged "show in details" (new column on `product_attributes`, migration). Paper and gsm as attributes. Risk: paper and gsm become variant dimensions, multiplying variants.
  - B. Typed product fields (`product_type`, `paper_type`, `paper_weight_gsm`, `thickness_mm`) on `products`, new migration, zod schema, ERP product form, extra fields in `shop_product` output.
  - C. CMS text per product. Not recommended: values must come from product data.
- Impact: new migration (A or B), `shop_product` output, `catalog-types.ts`, new component in `src/components/site/shop/`. If paper or gsm are reused from POD mapping, keep names aligned with `option-mapping.ts`. Gelato `[confirm]` items stay open.
- Dependencies: data model decision; shop texts for labels.
- Owner decisions: fields and units; model A or B; missing-value rule; whether paper is a variant.
- Agents: `software-architect` (model), `ux-ui-designer` (placement), `developer`, `business-analyst` (paper facts per product).

### 5. "Learn more" modal (phase 1, after 4)

- User story: As a shopper, I read how the prints are made without leaving the page.
- Acceptance criteria:
  1. Link sits under the details block and opens a modal (`dialog.tsx`).
  2. Esc closes it and returns focus to the link.
  3. Title and description are announced to screen readers.
  4. Copy is pt-PT first, then en and es; empty translation falls back to pt.
  5. No legal wording in the modal (owner and lawyer own it).
- Impact: copy in `shop-texts.ts` for v1; no new dependency; no data.
- Dependencies: item 4 placement; copy.
- Owner decisions: who writes the copy; code text (v1) or CMS text (after `shop-content-i18n` decision 4).
- Agents: `ux-ui-designer`, `developer`.

### 1. Size guide (phase 1, last)

- User story: As a shopper, I choose a size knowing its real dimensions and how it looks on a wall.
- Acceptance criteria:
  1. Guide opens from the variant picker (near the size option).
  2. Each size shows width x height in cm from structured data. Dimensions are never parsed from the option label.
  3. Choosing a size in the guide selects that variant.
  4. A size without dimension data shows no dimension row (no guess).
  5. Usable at 360 px width and by keyboard.
- Impact: dimension fields on size options or variants (migration); a wall visual as static illustration (v1) or product mockup (needs photos, see `ecommerce-flow-refactor.md:158`).
- Dependencies: dimension data; visual decision.
- Owner decisions: which sizes and source of dimensions; illustration or mockup; show cm only or also inches.
- Agents: `ux-ui-designer`, `developer`, `seo-specialist` (only if the guide is an indexable page).

### 3. Favorite count (phase 2, privacy-gated)

- User story: As a shopper, I see that other people like this print.
- Acceptance criteria:
  1. Count is shown only at or above the owner threshold; below it nothing is shown.
  2. The browser receives one number. No account id, name or per-user data.
  3. Count is cached for an owner-set time; it never changes the heart state.
  4. Removing a favorite or erasing an account is reflected within the cache window (erasure already cascades via FK).
  5. Number format follows the locale.
- Data and UI: new security definer function returning an aggregate (or null under threshold) for a product, reading `customer_favorites` (no direct grant). Keep it out of the cached `shop_product` payload, or cache it separately.
- Privacy and legal: aggregate counts on small bases can reveal membership; threshold and aggregate-only must be checked by `security-analyst`. "Social proof" wording may be a consumer-claim risk: owner and lawyer decide.
- Owner decisions: show at all; threshold; cache time; wording; confirm migration `20270202001000` is applied before relying on it.
- Agents: `security-analyst` (required), `developer`, `ux-ui-designer`, `data-integrity-auditor` (optional).

### 2. Reviews (phase 3, privacy-gated, largest)

- User story: As a shopper, I read ratings and photos from buyers of this print to trust its quality.
- Acceptance criteria:
  1. Only buyers can submit, through the post-delivery email link, one review per purchased order line (owner decided; see review flow below).
  2. Reviews start unpublished; only approved reviews are public; rejection reason stored.
  3. Rating is an integer 1-5. Average shown only at or above the owner threshold.
  4. Photos: owner sets size and types; stripped of metadata; private storage until approved.
  5. Customer can delete own review; erasure removes text and photos.
- Data and UI: new tables for reviews and photos (migration), RLS closed, writes through security definer functions, public read of approved rows only. New moderation permission in the action catalog (`src/lib/shared/auth/actions.ts` + SQL), not auto-assigned (`docs/fundacoes/roles-and-actions.md`). Rating JSON-LD `aggregateRating` in `seo.ts`, only with approved reviews (`seo-specialist`). Moderation screen belongs in ERP or CMS: owner decides. One space must not import another.
- Storage: reuse the media module (`docs/espacos/biblioteca-multimedia.md`) or another private bucket: owner and architect decide.
- Review flow (owner decision, recorded):
  1. Order reaches "delivered" (stage in `20270222000100_order_customer_stage.sql`; delivery signal source `[confirm]`: POD webhook vs manual) -> a job sends one email with a review link per order item.
  2. Link carries a single-use, expiring token tied to the order line (not a guessable id). Opening it needs no account (guest checkout `[confirm]`); the page shows only that product.
  3. Eligibility = the purchase, not the account: one review per order line. A second purchase of the same product gives a new review. Reviewing without a delivered order is impossible.
  4. Email goes through the existing email jobs (`src/lib/shared/jobs/email-send.ts`) and its suppression list (`20270202002300_email_events_suppression.sql`). No reminder (owner decided). Treated as marketing (owner decided): sent only to customers with recorded marketing consent, with an unsubscribe link `[confirm consent capture at checkout; lawyer to validate the EU/PT rule]`.
  5. Each review stores the order line id (unique), rating, text, optional photo, status (pending, approved, rejected). Replaces the earlier "one per product per account" idea.
  6. Refunded or cancelled lines cannot be reviewed (owner decided): no email, and the token is invalidated if the refund comes after sending.
  7. Delay: email sent 24 h after "delivered" (owner proposal), stored as one named constant so it can change.
  8. Display name: first name only (initial of surname optional); never email or full name. Customer may choose to publish anonymously.
- Open on this flow: token expiry; product variant shown on the review; returned (not refunded) lines; where marketing consent is captured today.
- Extra acceptance criteria: (a) the token works once and fails after expiry or use; (b) a delivered order sends exactly one email even if the webhook repeats (idempotent); (c) two purchases of the same product allow two reviews, a third attempt on the same line is refused.
- Review-critical only if it reads payment data. Reading orders to verify a buyer is read-only.
- Owner decisions: who may review; moderation (who, when, SLA); photos allowed and retention; display name; edit after publish; threshold; where moderation lives; review terms and privacy notice.
- Agents: `security-analyst` (required), `data-integrity-auditor` (buyer check), `software-architect`, `business-analyst` (buyer rules), `developer`, `seo-specialist` (rating markup), `code-reviewer`.

## 5. Risks

| Risk | Mitigation |
|---|---|
| Paper or gsm data duplicated in ERP and CMS | ERP is the source; CMS never stores these values |
| Paper as variant multiplies variants and price rows | Decide model A or B before build |
| Favorite count reveals individual favorites | Aggregate only, threshold, security-analyst review |
| Fake or unverifiable social proof | Owner and lawyer decide; show only verified counts |
| Review personal data (names, photos, faces) | Moderation, deletion, retention, private storage |
| Stale public cache for counts | Separate cache time; not in the shared product cache |
| Backlog gap on images may be stale (item 14) | Verify before size guide visuals |
| Gelato paper names `[confirm]` | Keep block values aligned with the mapping after portal check |
| Copy in three languages | pt-PT first; en and es owner review; fallback to pt |
| Five items at once | Phases; one item per change |

## 6. Open decisions for the owner

1. Details: model A or B; fields and units; missing-value rule; is paper a variant?
2. Size guide: source of dimensions; illustration or mockup; cm only or inches too?
3. Modal: who writes the copy; code (v1) or CMS text?
4. Favorite count: show at all; threshold; cache time; wording.
5. Reviews: who may review; moderation (who, when); photos (allowed, size, retention); display name; edit rules; threshold; moderation space (ERP or CMS).
6. Who owns pt-PT copy for all five items (see `shop-content-i18n.md` decision 6).

Owner decides all of the above. This plan does not approve any of them.
