# Gelato product sync: reduce rework when creating products

Status: proposal (product analysis, 2026-12-07). No code, schema or data changed. `[confirm]` = not verified in Gelato docs or sandbox.

## 1. Problem and current manual work

Goal: the owner registers a product once in the ERP; the Gelato side (productUid, print spec, destinations, cost quote, readiness) is filled or derived automatically.

Current state: pilot market PT (EUR) is open, Gelato provider is active with API key set, 0 variants are `supply = external`, 0 links, 0 destinations, 0 prices. Catalog: 71 active authorial products, 77 variants (73 stock, 4 made_to_order).

Manual steps per variant today (count from the form, not timed):

| # | Step | Where |
|---|---|---|
| 1 | Open variant, go to tab "Produção externa", set supply external | ERP |
| 2 | Find the matching product in Gelato (catalog search by attributes) | Gelato portal |
| 3 | Read its dimensions and orientation, convert mm to px by hand | Gelato + head |
| 4 | Copy and paste `productUid` | both |
| 5 | Type width, height, bleed, orientation, formats | ERP (`variant-pod-link-card.tsx`) |
| 6 | Check supported countries, enter destinations | Gelato + ERP |
| 7 | Save draft, then mark verified (`verified_by`) | ERP |
| 8 | Refresh cost quote, set market price | ERP |

About 10 to 12 touches across two systems per variant, with a mm-to-px conversion and a copy-paste of an opaque UID. Errors here cause wrong or reprinted items.

The ERP already holds the option combination per variant (`product_variant_options`, `signature`; `supabase/migrations/20261005000300_catalog.sql` lines 255-283). That is the source for the mapping, but no mapping to Gelato attributes exists yet.

Already built (do not rebuild): `PodProvider.getProduct` and `listDestinations` (`src/lib/shared/pod/provider.ts`), link and spec tables (migration `20261106000100`), quote refresh and readiness gates (`erp/pod/quote-refresh.ts`, `readiness.ts`).

## 2. What can be automated and what stays human

| Step | Automatable? | Gelato evidence |
|---|---|---|
| Validate productUid, get attributes | Yes | `GET /v3/products/{productUid}` returns attributes, weight, dimensions, `supportedCountries`, `notSupportedCountries`, `isStockable`, `isPrintable` (`docs/gelato/gelato-products-api.md` §4) |
| Destinations | Yes | Same response: `supportedCountries` gives the destination list; no per-country manual entry needed. `listDestinations` may be redundant `[confirm]` |
| Find productUid from attributes | Partly | `POST /v3/catalogs/{catalogUid}/products:search` with `attributeFilters` (§3); attribute values from `GET /v3/catalogs/{catalogUid}` (§2). The ERP option-to-Gelato-value mapping needs an owner-approved table |
| Print spec: px from mm | Partly | Dimensions in mm (§4); px = mm × DPI / 25.4. Gelato glossary cites ~300 DPI at final size `[SEARCH]`. Bleed in px is not documented for single-sheet products `[confirm]` (cover-dimensions §5 covers only multi-page books) |
| Orientation | Yes | `Orientation` attribute in §4 |
| Stock | Yes, for stockable items only | `isStockable` (§4); `POST /v3/stock/region-availability` (§7). Non-stockable items are infinite stock |
| Cost quote | Yes, with check | Quote takes `productUid` and optional `files` (`gelato-orders-api.md` §5). Quote without a print file `[confirm]` |
| Send without a Gelato store product | Hypothesis, supported by docs | Create order takes `productUid` + `files` (orders §1, lines 124-126, 170-176); `orderType: draft` exists (§1, §6). Ecommerce API (`gelato-ecommerce-api.md`) is for store products, a different flow, not needed for the ERP as store. Must confirm in a draft test `[confirm]` |
| Pay-first hold | Yes | Draft order (§1, §6) matches the "pay first, produce later" rule; draft behaviour `[confirm]` |
| Choose which products go external, set margin, approve print file | No | Business and financial decisions; verification stays human (`verified_by`) |

Not documented in the owner's docs: webhook authentication (no mention in `gelato-webhooks.md`), sandbox, rate limits, productUid format and stability `[confirm]`.

## 3. User stories (MVP first)

- **S0 spike (P0):** As owner, I know which Gelato behaviours hold before building. AC: in Gelato test mode, a draft order with `productUid` + file creates with no store product; a quote works without a file; bleed and DPI rule documented. Result recorded in the integration doc §14.
- **US-1 (P1) Validate UID at link time:** As owner, I cannot save a UID Gelato does not know. AC: save calls `getProduct`; not-found blocks the save; the attribute and dimension snapshot is stored; on API failure the link stays `draft`.
- **US-2 (P1) Destinations from the product:** As owner, destinations come from Gelato. AC: destination list = `supportedCountries`; `notSupportedCountries` shown as blocked; no free-text country entry.
- **US-3 (P1) Spec prefill:** As owner, width and height are proposed from product dimensions. AC: px proposed from mm and the approved DPI; bleed and formats are never set silently; owner confirms. Blocked by the DPI and bleed decision (section 4).
- **US-4 (P2) Suggest UID from options:** As owner, I get candidate UIDs from the variant's options. AC: search uses the approved mapping; candidates listed; the owner picks; nothing auto-links.
- **US-5 (P2) Group link:** As owner, I apply one mapping to all variants of a product. AC: each variant still needs its own verification.
- **US-6 (P3) Stock snapshot:** As owner, I see stock for stockable items. AC: `region-availability` checked for stockable items only; non-stockable treated as available.

## 4. Risks and open owner decisions

Risks:
- Wrong mapping sends the wrong product to print. Mitigation: getProduct attribute check against the variant options, plus human verify.
- Wrong px or missing bleed means reprint cost. Mitigation: DPI and bleed rule plus Gelato validation at draft creation `[confirm]`.
- Product UIDs can change or retire in Gelato. Store UIDs as opaque; re-validate before send.
- Bulk validation hits rate limits (429 exists, numbers unknown `[confirm]`).
- No sandbox documented; test orders may be billed `[confirm]`.

Open questions for the owner (ask, do not assume):
1. Which products and variants go external first (pilot list), and which stay stock?
2. Mapping rule: which ERP option (size, paper or finish, orientation) maps to which Gelato attribute value? Who owns the table?
3. Target DPI and bleed in px per product type?
4. Who supplies print files (designer upload per variant, or generated from artwork)? Accepted formats (PDF/X, PNG)?
5. Confirm the architecture: orders by `productUid` only, no Gelato store product.
6. Keep per-variant four-eyes verification, or allow bulk verify after automated checks?
7. Is a Gelato sandbox or test key available for S0?

## 5. Out of scope

- Code, schema, migrations, data, tests.
- Gelato store products and Ecommerce API publishing (only if the owner wants a Gelato-hosted store).
- Pricing, margin, tax and shipping policy (integration doc §5 and §13).
- Print file generation and artwork tooling.
- Order flow, webhooks and reconciliation (covered in the integration doc).
- Any go-live or release date.
