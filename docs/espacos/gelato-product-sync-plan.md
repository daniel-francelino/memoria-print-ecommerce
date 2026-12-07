# Gelato product sync: development plan

Status: plan (2026-12-07). No code, schema or data changed. Source: `gelato-product-sync-analysis.md`. Prior context: `gelato-integration.md` §2, 9, 14, 15 and `docs/auditorias/gelato-integration-review.md`. `[confirm]` = unverified in Gelato docs.

## Principles

- Reuse: `PodProvider` (`src/lib/shared/pod/provider.ts`, `types.ts`, `gelato/*`, `fake/`), `src/lib/erp/pod/provider-factory.server.ts`, `links.functions.ts` (`pod_link_variant`, `pod_set_destination`, `pod_set_link_status`), `quote-refresh.ts`, `readiness.ts`, `file-spec.ts` (SQL is the source of truth, TS mirrors), UI `src/components/erp/catalog/variant-pod-link-card.tsx`, `variant-external-supply.tsx`, `variant-pod-destinations-card.tsx`, `variant-pod-quotes-card.tsx`, `variant-pod-readiness-card.tsx`.
- Gelato-specific code stays in `src/lib/shared/pod/gelato/*`; the ERP only sees provider-neutral types.
- Verification stays human (`verified_by`). Nothing auto-links, nothing sets bleed or formats silently.
- This feature is catalog/link side. It does not touch Gelato send, Gelato webhooks, payments or margin logic, except where noted.

## Blocked on owner (do not assume)

1. Pilot list: which products/variants go external first.
2. Option-to-Gelato-attribute mapping rule and who owns the table (blocks US-4).
3. Target DPI and bleed in px per product type (blocks US-3 px proposal).
4. Print file source and accepted formats (blocks quote-with-file and anything file related).
5. Bulk verify vs per-variant four-eyes (blocks US-5 verify behaviour).
6. Gelato test key / sandbox availability (blocks S0 live part).
7. Confirmation of "orders by `productUid` only, no Gelato store product" (analysis Q5).

## Phase S0: spike (no product code)

- Scope: close `[confirm]` items: `GET /v3/products/{uid}` real shape (`supportedCountries`, `notSupportedCountries`, `isStockable`, dimensions, attributes), `listDestinations` redundancy, quote without file, draft order by `productUid` + file without store product, bleed/DPI rule, rate limits, productUid stability, webhook auth.
- Files: none in `src`. Record results in `docs/espacos/gelato-integration.md` §14 (separate, approved doc edit). Before any real call, fix the known adapter divergences (quote path v3 vs v4) listed in the audit; that fix is its own small patch in `src/lib/shared/pod/gelato/endpoints.ts` and is critical zone (Gelato send/quote path), so `code-reviewer` + `ecommerce-integrations`.
- Offline part (unblocked): compare docs in `docs/gelato/` against `gelato/schemas.ts` and `unconfirmed.ts`; live part blocked on owner item 6 (test mode only, never live key).
- Validation: none for code; if the endpoint fix is done, `npm run typecheck`, `npm run lint`, existing `gelato.test.ts` and `contract.test.ts`.
- Risk: test orders may be billed. Rollback: nothing to roll back; doc only.

## Phase 1 (MVP): validate UID at link time and destinations (US-1, US-2)

Unblocked by owner decisions: it needs only a valid test/real key for read calls.

- Scope: on save, call `getProduct`; unknown UID blocks the save; store a normalized snapshot; destinations proposed from `supportedCountries`, `notSupportedCountries` shown blocked; on API failure the link stays `draft` with a clear message.
- Provider interface: extend `PodProduct` in `types.ts` with typed optional fields (`dimensionsMm`, `orientation`, `attributes`, `supportedCountries`, `notSupportedCountries`, `isStockable`); parse in `gelato/schemas.ts` and `gelato/mapping.ts` (add `mapping.test.ts` cases); implement the same in `fake/`. `listDestinations` stays optional; remove only if S0 shows it redundant.
- Server: new function in `links.functions.ts` (read-only "inspect product", requires `Action.Pod.Link`) using `provider-factory.server.ts`; `linkVariantToPod` calls it before the RPC. No permission is added.
- Data (proposal, needs approval): store the snapshot. Prefer reusing the existing `spec` jsonb in `pod_variant_links`; if a separate column is needed, a new migration `AAAAMMDDNNNNNN_pod_link_snapshot.sql` extending `pod_link_variant` (never edit `20261106000100`). Destinations keep going through `pod_set_destination`; free-text country entry removed from UI only.
- UI: `variant-pod-link-card.tsx` (inspect button, snapshot summary, error states), `variant-pod-destinations-card.tsx` (checklist from Gelato, blocked countries disabled). Reuse `src/components/shared/{ui,admin}`; texts via constants.
- Tests (list only): schema parse of product response (full, missing fields, 404); mapping to `PodProduct`; fake provider parity (`contract.test.ts`); link save blocked on not-found; link stays draft on API error; destinations derived from supported minus unsupported.
- Validation: `npm run typecheck`, `npm run lint`, `npm run check:consistency` and `npm run db:types` only if SQL is added, `npm run format:check`.
- Review: moderate. Not critical zone (read-only provider call, catalog data). `code-reviewer`; add `data-integrity-auditor` only if SQL changes.
- Risks: response shape differs from docs (mitigated by S0 and tolerant zod parsing); rate limit on repeated inspect (one call per save, no bulk). Rollback: revert UI/server patch; snapshot column nullable and unused by other code.

## Phase 2: spec prefill (US-3) and UID suggestion (US-4)

Starts only after owner items 3 and 2 are answered. Until then, ship nothing from this phase.

- US-3: pure helper (mm to px at the approved DPI) in `src/lib/erp/pod/file-spec.ts` or a sibling, mirroring the SQL rule; prefill width, height, orientation in `variant-pod-link-card.tsx` as proposals the owner confirms. Bleed and formats are never prefilled unless the owner supplies the rule. Tests: conversion rounding, orientation swap, mirror with SQL limits (`file-spec.test.ts`).
- US-4: add optional `searchProducts(attributeFilters)` to `PodProvider` (Gelato `products:search`, `GET /v3/catalogs/{catalogUid}`); mapping table owned by the owner (proposal: config constant first, a table only if it must be edited in the ERP, which needs approval and a `has_action` write function). Suggest only; owner picks; Phase 1 validation still runs. Tests: filter building from options, empty/multiple candidates, no auto-link.
- Data: none in the constant-based option; otherwise new migration, approval needed.
- Review: moderate; mapping errors send the wrong item to print, so `code-reviewer` + owner sign-off on the mapping table. Print spec feeds file validation used at send, so treat `file-spec` changes as touching the critical zone (Gelato send): `ecommerce-integrations` + `data-integrity-auditor`.
- Validation: typecheck, lint, check:consistency (SQL/TS spec mirror), format:check.
- Rollback: feature is suggestion-only; remove UI affordance, no data migration needed.

## Phase 3 (later): stock snapshot and group link (US-6, US-5)

- US-6: optional `getRegionAvailability` on `PodProvider`, only for `isStockable`; display in readiness card. Do not gate sending on it until the owner decides (availability gating touches the critical zone).
- US-5: apply a mapping to all variants of a product, creating `draft` links only; each variant still verified individually unless the owner approves bulk verify (item 5). Bulk calls need throttling after S0 rate-limit findings.
- Review: US-6 read-only display moderate; any gate on send is critical. US-5 moderate.

## Quote refresh and pricing

Quotes keep using `quote-refresh.ts` unchanged. Quote with print file depends on S0 and owner item 4. Any margin or price rule is the critical zone (`financial-auditor`) and is out of this plan.

## What NOT to build

- Gelato store products or Ecommerce API publishing.
- Auto-link, auto-verify or silent bleed/format defaults.
- A second provider abstraction, a new link table, or a new permission assigned automatically.
- Print file generation or artwork tooling.
- Order flow, webhook, reconciliation or pricing/margin changes.
- Bulk validation of the whole catalog before rate limits are known.
- Any real (live) Gelato call, commit, push, or release date.

## Phase review summary

| Phase | Critical zone | Review |
|---|---|---|
| S0 (quote path fix) | Yes (Gelato send/quote path) | code-reviewer + ecommerce-integrations |
| 1 | No | code-reviewer (+ data-integrity-auditor if SQL) |
| 2 | Partly (file spec used at send) | code-reviewer + ecommerce-integrations + data-integrity-auditor |
| 3 | Only if gating send | code-reviewer; add specialists if a gate is introduced |

## PO decisions (2026-12-07, pending owner confirmation)

Basis: read-only ERP query on production (2026-12-07). 71 authorial products; 70 active stock print variants; 75 print variants in total (4 made-to-order in "Print Personalizado", 1 inactive in archived "Palm coast"); 3 frame variants (Moldura, out of scope). Every authorial product has one size variant. No order rows exist for any active stock print variant, so demand cannot rank the pilot. Every line below is a PO decision pending owner confirmation.

| Item | Decision | Rationale | How to reverse |
|---|---|---|---|
| 1. Pilot list | Max 2 variants, one per size: `MP-ABE022-A4-CF-250` (A4) and `MP-AVI068-A5-CF-250` (A5). Rule: authorial, active, Print, stock, lowest SKU per size. All others stay unlinked. | Smallest set that tests both sizes on the standard paper (CF 250g). Excludes frames, custom made-to-order and archived items. | Owner picks any other active A4/A5 CF 250g SKU. Data choice, no code. |
| 2. Option mapping | Config constant (table below). Map the (Papel, Gramatura) pair to one Gelato `PaperType`, not two separate maps. Unknown values stay `[confirm]`. No auto-link. | Gelato appears to fold paper and weight into one `PaperType` value (e.g. `100-lb-text-coated-silk`, `170-gsm-65lb-coated-silk`, `gelato-products-api.md` §3, §5) `[confirm]`. | Edit the constant. No data change; links re-verified. |
| 3. DPI | 300 px per inch. A4 = 2480 x 3508 px; A5 = 1748 x 2480 px (mm / 25.4 x DPI, rounded). | `docs/gelato/` gives no DPI for posters. The "~300" in the analysis came from an unverified search, so this is a placeholder `[confirm]`. | Change constant. Spec hash changes, so existing `print_files` must be re-registered (`pod_register_print_file`). |
| 4. Bleed | 0 px. | `gelato-products-api.md` §5 gives `bleedSize` only for photo-book covers; no single-sheet poster bleed is documented. ERP already defaults `bleed_px` to 0 (`20261107000100`). Print houses often need bleed: real risk. | Set `bleed_px` on the link spec; SQL check then demands larger files. Verify at S0 with a quote or draft that uses a file. |
| 5. Print file source and formats | One raster file per variant from existing product media (`media_versions`, private Supabase Storage bucket `media`), registered with `pod_register_print_file`. JPEG and PNG only. No WebP, PDF or PDF/X in pilot. No file generation. Owner checks each file manually. | ERP media accepts JPEG, PNG, WebP (`20261005000500`). Gelato lists PDF, PNG, TIFF, SVG, JPEG (`gelato-orders-api.md`, "Arquivos de impressão" and §1 `files`); WebP is not listed. Spec default is already jpeg + png. Gelato fetches files by URL: how the ERP exposes a time-limited URL is `[confirm]` in send design. | Change `formats` in the link spec. Allow WebP only after a conversion decision. |
| 6. Bulk verify | Keep per-variant verification (`verified_by`). No bulk verify in pilot. | An attribute match proves a UID exists, not that it is the owner's intended product. | Owner approves group verify after the pilot passes (Phase 3, US-5). |
| 7. Catalog | Search base: Gelato catalog `posters` for A4/A5 prints `[confirm]`. | Example catalog in `gelato-products-api.md` §1-2. Not checked live. | Change `catalogUid` in the constant. |
| 8. Coating and colour | Not mapped. If search returns several candidates, owner picks. Never set `CoatingType` or `ColorType` silently. | Docs show `CoatingType: none` and `ColorType: 4-4` only as examples (§3). | Add mapping after catalog check. |
| 9. Data hygiene | No change made. Owner to decide: duplicate option "Papel Couché Fosco - 250g" (archived "Palm coast"); variant count now 78 vs 77 in analysis. | Found in read-only query. | Owner cleanup. |

Mapping proposal (config constant, ERP option to Gelato attribute):

| ERP option | Variants (live) | Gelato attribute | Proposed value |
|---|---|---|---|
| Tamanho "A4 (21x29,7cm)" (short `A4`) | 39 | PaperFormat | `A4` `[confirm]` |
| Tamanho "A5 (14,8x21cm)" (short `A5`) | 33 | PaperFormat | `A5` `[confirm]` |
| Tamanho "20x20cm", "40x50cm" | 1 each (custom, made-to-order) | none | Not mapped |
| Papel "Papel Couché Fosco" (CF) + Gramatura "250g" | 73 | PaperType | Coated silk-family 250 gsm value `[confirm]`; exact string not in docs |
| Gramatura "180g" | 1 | PaperType | Not mapped (not in pilot) |
| Papel "Papel Couché Fosco - 250g" | 1 (archived) | none | Not mapped; data issue (item 9) |
| No ERP option (derived) | all | Orientation | `ver` for A4/A5 portrait, from Gelato product dimensions `[confirm]` |
| No ERP option | all | CoatingType, ColorType | Not set (item 8) |

Not decided (needs owner or a live Gelato read, neither done here): exact Gelato values for PaperFormat and PaperType; DPI; poster bleed; whether Gelato validates files at quote time; time-limited file URLs; any Gelato store product (out of this round). No live Gelato call, no database write, no other file edited.

## Implementation status and pending (2026-12-07)

Implemented in the working tree, uncommitted, never run against live Gelato or the production database. Reviews: `docs/auditorias/gelato-product-sync-phase1-review.md`, `gelato-product-sync-phase23-review.md` (findings fixed).

| Phase | Done |
|---|---|
| S0 offline | Adapter vs `docs/gelato/` compared. Quote path v4 and `orderReferenceIds` filter were already correct in code. |
| 1 | Validate `productUid` at link time (`getProduct`), snapshot in `spec.provider_snapshot`, destinations from supported minus unsupported countries, inspect button. |
| 2 | Spec prefill from mm at 300 DPI (proposal, one click), UID suggestion via `products:search` and the option-mapping constants. |
| 3 | Stock display only (never gates sale or send), group link that creates drafts only for one unambiguous validated candidate. |

Where: `src/lib/erp/pod/{product-inspect,product-suggest,option-mapping,file-spec-prefill,product-availability,group-link}.ts`, server functions in `links.functions.ts`, UI in `variant-pod-link-card.tsx`, `variant-pod-destinations-card.tsx`, `variant-pod-readiness-card.tsx`, `product-pod-group-link-card.tsx` (in `product-form.tsx`), provider in `src/lib/shared/pod/`. Validation run: typecheck, lint, format:check, check:consistency and scoped vitest all exit 0; UI never exercised in a browser.

### Pending: needs the owner

1. Apply `supabase/migrations/20270206000100_pod_link_snapshot_compare.sql` (written, not applied anywhere), then run `npm run db:types`. Without it, re-saving a link after its snapshot changes resets verification. Check manually after applying.
2. Confirm or change the PO decisions above (pilot SKUs, 300 DPI, bleed 0, JPEG/PNG only, per-variant verify).
3. Gelato values `[confirm]`: `PaperFormat` A4/A5, catalog `posters`, and the `PaperType` string for Couché Fosco 250g (set `POD_PAPER_MAPPING` in `option-mapping.ts`). Until the paper value exists, group link skips variants with unmapped options and suggestions filter by size only.
4. Spike S0 live (test mode only): real `GET /v3/products/{uid}` shape (docs show `dimensions` only in search, so `dimensionsMm` is likely empty), poster bleed/DPI, file validation at quote or draft, rate limits (group link uses 500 ms and 10 variants, both guesses), UID stability.
5. Quote recipient: adapter sends a country-level recipient, docs require name, address, city, post code and e-mail. Critical zone (quote refresh): needs a decision on placeholder vs real address, then `code-reviewer` + `ecommerce-integrations`.
6. `GelatoUnconfirmed.SearchReferenceFilter` stays false (docs do not say if drafts and canceled orders are included): resend duplicate-order risk.
7. `PodOrderStatus` lacks `in_transit`, `returned`, `pending_approval`, `pending_personalization`, `digitizing`, `not_connected`; needs `pod_status_map` SQL rows.
8. Gelato store and templates: owner idea to create a draft store product from a template to preview the image. Needs a Gelato `storeId` and templates in the dashboard; out of scope of orders (they go by `productUid`).
9. Data hygiene: duplicate option "Papel Couché Fosco - 250g" on archived "Palm coast"; 78 variants live, not 77.
10. Real variants are all `supply = stock`: switch the chosen pilot variants to `external` in the ERP, link, register the print file, verify, price in EUR. Prices, print files and verification are manual by design.

### Pending: technical, no owner decision needed

- Handler-level tests for the new server functions (no `createServerFn` mocking style exists in the repo).
- Review minor m4: no confirmation step before group link writes up to 10 drafts.
- Warnings after save use a success-style toast (`useServerAction` has no warning toast).
- Product-level stock regions are shown as returned by Gelato, with no country-to-region mapping.
- `AGENTS.md`, imported by `.claude/CLAUDE.md`, does not exist at the repo root.
