# Product content blocks (details, learn more, comparison, size guide)

Status: approved by owner, ready to implement, with section 3 (screenshot revision) pending owner confirmation of the kind list. Replaces options A/B/C of `docs/espacos/shop-product-page-plan.md` section 4 (items 4, 5, 1). No code changed yet.

## 1. Owner decisions (kept)

| # | Decision |
|---|---|
| 1 | Each text is a rich text written once and reused |
| 2 | Size guide: reusable; may be only an image; sizes in cm only |
| 3 | Blocks link ONLY to categories (one block per kind per category). No product override, no opt-out |
| 4 | No block for the category: hide that section |
| 5 | pt-PT, en and es at launch; pt fallback stays in code for empty fields |
| 6 | Assistant writes the drafts, owner approves |
| 7 (superseded by section 3) | Earlier: learn more merged into details |

## 2. Reuse evidence (E = verified)

| Piece | Evidence | Reuse |
|---|---|---|
| Rich text `{pt,en,es}` jsonb | `site_is_rich_translatable`, `supabase/migrations/20270207000100_site_product_description.sql:7-16` | Validator for body |
| Editor | `src/components/cms/editor/rich-text-editor.tsx:189-208`: StarterKit (headings 2-3, bullet and ordered lists, quote, rule), Link, TextAlign, Marker, AccentText, HandwrittenNote, custom `image` node, CharacterCount | Reuse |
| Image in rich text | Block node `image` with `versionId` (media version), `alt`, `align` (`rich-text-editor.tsx:128-155`; zod `richtext.ts:139-148`); `docImages()` lists version ids (`richtext.ts:63-75`); page blocks collect them for the published media map (`src/lib/shared/content/blocks.ts:1403`) | Reuse: stored by media version id, no URL |
| Not in editor | No columns, no task or check list node, no divider-with-meaning (`RichNode` union, `richtext.ts:20-36`); product description forbids images (`product-description.ts:12`) | Add (section 4) |
| Public render | `src/components/site/shop/product-description.tsx:10-22`, `product-description.ts:19,34-37,66-71`; image case in `src/components/site/render/rich-text.tsx:157` | Reuse; allow images for blocks only |
| Server join | `withProductImages`, `showcase-join.ts:64-83` | Add blocks, `shop_product` SQL untouched |
| Snapshot | `site_draft_snapshot()` format 6 (`...sql:24-83`) | Format 7 with blocks |
| Media usage | `media_usages` view lists only product, collection, variant images (`20261005000500_media.sql:109-123`) | New migration redefines the view with a `content_block` branch so a used image cannot be deleted silently (verify the delete guard) |
| Permission | `site.view`, `site.catalog` (`actions.ts:117-120`) | No new action |
| Category | `products.category_id` single, not null (`20261005000300_catalog.sql:240`) | No multi-category tie |

## 3. Screenshots mapped to blocks

| # | Screenshot element | Source | Kind | Editor capability |
|---|---|---|---|---|
| 1 | "Guia de tamanhos" button beside size select | Fixed UI + presence of block | `size_guide` | none (button label in `shop-texts.ts`) |
| 3 | Size guide modal: title + one image | `size_guide` block (image, optional text); title from `shop-texts.ts` | `size_guide` | existing image node or `image_version_id` field. Inches are inside the owner's image; fine, owner's choice |
| 1 | Link "Saiba mais sobre os nossos produtos" | Shown when the category has a `learn_more` block | `learn_more` | none |
| 2 | Big modal: title, intro, headings, paragraphs, image + text columns | Block body + block `title` (translatable) | `learn_more` | headings (exist), paragraphs (exist), NEW `imageText` node (image beside text) |
| 1, 4 | Collapsible card "Tela vs Poster / As suas diferenças" with two columns, each with photo, check bullets and footer note | Structured block, not free rich text | `comparison` | NEW structured form (below) plus check-list rendering |
| (not in scope) | AI review summary, "Produzido por encomenda"/delivery/returns ticks, "Papel resistente" bar, Poster/Tela toggle, gift button, favorites | Reviews, shop policies, separate features | none | Out of this design |

### Decision: do the card and the big modal need their own kinds? Yes

| Option | Verdict |
|---|---|
| Divider trick (previous recommendation): one `details` text, page shows before the divider, modal shows all | Dropped. The screenshots show page content (collapsible card) and modal content (long marketing text with images) that are different in shape and purpose, not a prefix of the same text |
| **Four kinds: `details`, `learn_more`, `comparison`, `size_guide`** | **Recommended** |
| `details` merged with `comparison` | Not recommended: comparison needs a fixed two-column structure with image per column |

Kind purposes:

| Kind | Where | Body | Notes |
|---|---|---|---|
| `details` | Short block on the page (type, paper, weight, thickness, how made) | rich text, bullets shown with check marks | Matches the original owner request; not visible in the screenshots, kept at the bottom of the page |
| `learn_more` | Large modal opened by the "Saiba mais" link | `title` + rich text with images and `imageText` rows | Reusable across categories |
| `comparison` | Collapsible card | `title`, `subtitle`, `columns[2..3]` each `{heading, image_version_id, bullets (rich text list), note (plain text)}` per language | Structured jsonb validated in SQL and zod; no generic columns node |
| `size_guide` | Modal from the variant picker | `image_version_id` and/or rich text | Image required or non-empty body |

### Conflict to flag

The owner's earlier decision merged learn more into details. The screenshots show a separate large modal and a separate comparison card, so the merge no longer fits. If the owner still wants only `details` + `size_guide`, the fallback is: `details` body holds everything, the modal shows the whole body, and no comparison card. Recommendation: accept four kinds; `comparison` can ship last and is optional per category (hidden when absent).

## 4. Extra editor work

| Need | Work | Size |
|---|---|---|
| Check-list bullets | Render `bulletList` inside `details` and `comparison` with check icons by CSS class; no new node | S |
| Image inside text | Existing `image` node enabled for blocks (`images` prop true, `pictureOf`/`rememberPicture` wired to the media picker); public render allows images for blocks only | S |
| Image beside text | New node `imageText` (attrs `versionId`, `alt`, `side` left or right; content: headings, paragraphs, lists). Add to `RichNode` union, zod, editor extension, render (two-column from md up, stacked on mobile), `docImages` visit | M |
| Comparison form | Structured form, not Tiptap (per column: heading, image picker, bullets editor using a small rich text, note) | M |
| Modal title | Translatable `title` column on the block | S |

Image storage: always `media_versions.id` in the document or column, never a URL; the snapshot media map resolves it to `large/small` like `showcase-join.ts:22-33`; `docImages` plus the comparison and size-guide image columns feed the media map and the `media_usages` branch.

## 5. Data model

| Table | Columns | Notes |
|---|---|---|
| `site_content_blocks` | `id`, `kind` check in (`details`,`learn_more`,`comparison`,`size_guide`), `name` (internal, max 80), `title jsonb null` (translatable, for modal/card), `body jsonb` (rich translatable; for `comparison` a structured jsonb validated per kind), `image_version_id null`, `image_alt jsonb`, `version int`, `updated_at/by` | Per-kind check constraint or validator function |
| `site_category_content_blocks` | `category_id fk`, `kind`, `block_id fk`, `primary key (category_id, kind)` | Composite FK `(block_id, kind)` |

Resolution: block linked to `products.category_id` for each kind, else hidden. RLS on, select `site.view`, no anon grants. Delete of a linked block refused (`block_in_use`).

| Function (security definer) | Guard | Behaviour |
|---|---|---|
| `site_content_blocks_list()` | `site.view` | Rows plus category counts |
| `site_content_block_save(id, kind, name, title, body, image, alt, version)` | `site.catalog` | Create (`version=0`) or update, `version_conflict` |
| `site_content_block_delete(id)` | `site.catalog` | Refuse if linked |
| `site_category_blocks_set(category, details_id, learn_more_id, comparison_id, size_guide_id)` | `site.catalog` | Replace links, null clears, validate kind |
| `site_draft_snapshot()` (replace) | existing | Format 7: `showcase.blocks[]`, `showcase.categoryBlocks{categoryId:{details,learnMore,comparison,sizeGuide}}`; products carry `categoryId` |

No new action.

## 6. Storefront

| Concern | Design |
|---|---|
| Read path | `withProductImages` resolves category blocks from the snapshot, adds `product.contentBlocks` (each `{title, body, image, ...}` or null); extend `shopProductSchema` (`catalog-types.ts:126-142`) with optional fields. Price, variants, cart unchanged |
| Sanitising | `descriptionDoc` and link resolver reused; images only through block image fields or `image`/`imageText` nodes resolved via the media map; unknown nodes dropped; no raw HTML |
| Details | `product-details-block.tsx` near the bottom, check-style bullets |
| Learn more | Link under product description opens a large `dialog.tsx` (scrollable, Esc, focus return, title from block) |
| Comparison | Collapsible (`collapsible.tsx`) card, two columns, stacked on mobile |
| Size guide | Button beside the size select in `variant-picker.tsx` opens `dialog.tsx` with image (+ text) |
| Missing | Each section hidden when absent; pt fallback per empty field in code |
| Texts | `shop-texts.ts` pt/en/es: button and link labels, close |

Space rule: block editing UI in CMS (`src/routes/admin/_app/(cms)/site/catalog/blocks/`, category assignment table on that screen); public render in `src/components/site/shop/`; no cross imports; ERP unchanged.

## 7. Migrations

| # | File | Content |
|---|---|---|
| 1 | `2027MMDD000100_site_content_blocks.sql` | 2 tables, per-kind checks, composite FK, RLS |
| 2 | `2027MMDD000200_site_content_blocks_rpc.sql` | list/save/delete/category set, grants |
| 3 | `2027MMDD000300_site_snapshot_blocks.sql` | snapshot format 7, block images in the media map |
| 4 | `2027MMDD000400_media_usages_content_blocks.sql` | `media_usages` view with `content_block` branch (images in body and `image_version_id`) |

Then `npm run db:types`, `check:consistency`. Not applied by the agent.

## 8. Tasks (none critical per CLAUDE.md section 4)

| Task | Scope | Depends | Parallel with |
|---|---|---|---|
| T1 | Migrations 1-2 (+4), db types | none | T8, T3a |
| T3a | Editor: `imageText` node, check-list CSS, images enabled for blocks (RichNode, zod, extension, `docImages`) | none | T1, T8 |
| T2 | Migration 3, `PublishedSite` zod, snapshot parse tests | T1 | T3b |
| T3b | CMS block library screen (per kind forms, comparison form, media picker, version lock, category assignment table) | T1, T3a | T2 |
| T4 | Shop join with category lookup, `catalog-types`, unit tests (inherit, none, empty-language fallback) | T2 | T3b |
| T5 | Details block + learn-more link and modal | T4 | T6, T7 |
| T6 | Size guide button and modal (360 px, keyboard) | T4 | T5, T7 |
| T7 | Comparison collapsible card | T4 | T5, T6 |
| T8 | Assistant writes pt-PT, en, es drafts for details, learn more, comparison (and size guide text if any); owner approves; entered via CMS after T3b | none (entry needs T3b) | T1 |
| T9 | Publish check: block empty in en/es | T3b | T5-T7 |

Review: `code-reviewer` on T1-T2 (RLS, guards, media usage) and T4 (schema compatibility, price/variant regression).

## 9. Open questions (owner)

| # | Question | Recommended |
|---|---|---|
| 1 | Accept four kinds (`details`, `learn_more`, `comparison`, `size_guide`) instead of the earlier merge? | Yes; ship `comparison` last |
| 2 | Is `details` still wanted as its own block, since the screenshots show its content inside the comparison card? | Keep it; hidden when absent, so costless |
