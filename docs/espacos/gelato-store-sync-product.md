# Gelato store sync: product definition

Status: proposal (2026-12-07). Not approved. No code, SQL or external call. Basis: `gelato-product-sync-plan.md`, `docs/gelato/gelato-ecommerce-api.md`, `docs/gelato/gelato-webhooks.md`, owner facts from a read-only GET on 2026-12-07. `[confirm]` = not verified in Gelato docs or live.

## 1. Problem and value

The owner creates each print product twice: in Gelato (store product from a template) and in the ERP (image, title, description, variants). Goal: create it once in the ERP and push it to the Gelato store as a draft, keeping the Gelato IDs linked to the ERP product and variants.

The public site needs no change. A variant is buyable only when it has a verified Gelato link (existing rule: `supply = external`, `status = active`, `pod_variant_links.status = verified`, verified destination, active price). This feature only brings a variant closer to "ready". Verification, price and print file stay manual.

## 2. Verified facts

- Store `d4b88b1b-...` and A4 template `0e265d8a-...` exist. Only one template exists today.
- Template: 1 variant, productUid `flat_a4-8x12-inch_200-gsm-80lb-uncoated_4-0_ver` (200 gsm uncoated, not the Couché Fosco 250 g sold by the ERP). No variant options. 1 image placeholder named `38.sao-bento-station-1.png` (API needs the exact name).
- Printable area 218 x 308.29 mm (includes bleed). At 300 DPI: about 2575 x 3641 px. The plan's A4 spec (2480 x 3508 px, bleed 0) is too small for this template. Plan item "bleed 0 px" is wrong for this template.
- The productUid name says "8x12-inch" (203 x 305 mm). Do not derive size from the UID; use attributes from Get product `[confirm]`.
- `previewUrl` is a presigned URL that expires in 24 h. Never store it; fetch when needed.
- Endpoints (`ecommerce.gelatoapis.com/v1`): get template, create-from-template (`publishProduct` default `true`; send `false` for draft), get product, update (PUT), validate, publish, disconnect, delete.
- Status: `created`, `publishing`, `publishing_error`, `active`; `publishing_queued` and `review_failed` appear in other sections `[confirm]`. Variant `connectionStatus`: `created`, `connected`, `not_connected`, `ignored`.
- Publish on a store with no external platform makes the product `active` at once `[confirm for this store]`.
- Disconnect sets all variants to `not_connected`. Their orders do not go to production until reconnected. Whether this also blocks orders placed by `productUid` (current send path) is `[confirm]`.
- PUT replaces all fields. Omitted fields are cleared (description, tags, variant options, externalId, etc.).
- Delete removes product and variants. On an external-store error it can return 200 with body "Cant delete product." and delete nothing. Check body, then Get product.
- Validate does not check prices for Gelato stores (scope accepted, no checks).
- Webhooks exist: `store_product_created/updated/deleted`. Store-product webhooks are not needed for the MVP (polling).

## 3. Scope

In:
- "Create in Gelato" button on the ERP product page, with a template modal (template ID, A4 prefilled as suggestion).
- Pre-checks before creation.
- Create as draft (`publishProduct = false`), store Gelato product ID and variant `productUid`s linked to ERP.
- Status tracking after create, publish and update.
- Explicit Publish button.
- Push of ERP changes (update) on explicit action only.
- Disconnect and delete, with ERP link handling.
- Link write only from the Gelato response (no typed UIDs).

Out:
- Verify link, set price, set destination, set print file, quote (all manual, existing flow).
- Creating or editing templates in Gelato (manual in the Gelato dashboard).
- Reverse sync (Gelato to ERP), import of Gelato products, bulk create of many products.
- Gelato order, webhook, send or pricing changes.
- Site changes.
- Other platforms (Shopify etc.).
- Stock.

## 4. Permissions (proposal, not assigned to any existing role)

| Action | Proposed permission | Note |
|---|---|---|
| View store product status and template list | `pod.view` (existing) | read only |
| Create draft, update, disconnect, delete | `pod.store.manage` (new) | writes to Gelato |
| Publish | `pod.store.publish` (new) | makes product active; separate from manage |
| Verify link (unchanged) | `pod.link` (existing) | manual, four-eyes per owner |

New actions follow `Action.Pod.Verb` in `src/lib/shared/auth/actions.ts` plus SQL. Do not assign to roles automatically (`docs/fundacoes/roles-and-actions.md`).

## 5. User stories and acceptance criteria

Each story lists testable acceptance criteria (AC). Test on the owner's real store only in draft mode unless the owner approves a publish or delete.

**US-1 Choose template.** As owner, I pick a Gelato template in a modal before creating.
- AC1: modal shows the Gelato template ID field, prefilled with the A4 template ID as a suggestion. The owner can change it.
- AC2: an unknown or unreadable template ID blocks create with a clear message. Nothing is sent.
- AC3: the modal shows the template variant `productUid` and placeholder name before confirm.

**US-2 Pre-checks before create.** As owner, I see why a product cannot be created yet.
- AC1: blocks if the product has no image, no title, or the image format is not JPEG/PNG.
- AC2: blocks if the image resolution is below the template printable area at the approved DPI (A4 template: about 2575 x 3641 px at 300 DPI) `[DPI decision pending]`.
- AC3: blocks if the template variant `productUid` does not match the ERP paper and size for the variant (see decision D1).
- AC4: blocks if a Gelato product is already linked to this ERP product (no duplicate create).
- AC5: warns if description is empty (not a blocker unless the owner decides so, D7).
- AC6: each failed check names the field and the fix. No Gelato call happens if a blocking check fails.

**US-3 Create draft in Gelato.** As owner, I create the product in the Gelato store as draft.
- AC1: request sends `publishProduct = false`. Status after create is `created` (draft), not active.
- AC2: the ERP stores the returned Gelato product ID and each variant `productUid` and variant ID, linked to the ERP product and variant.
- AC3: each ERP variant link is created as `draft` (not `verified`). Verification stays manual.
- AC4: the image is sent under the placeholder name from the template, from a file the ERP serves through a short-lived URL. No permanent public URL is stored.
- AC5: if Gelato returns an error or unknown result (timeout), the ERP stores status `create_failed` or `unknown` and does not create a second product automatically. Owner can check Gelato (by external ID) before retrying.
- AC6: the Gelato response, not the request, is the source for stored IDs.

**US-4 Track status.** As owner, I see the Gelato status of a product.
- AC1: after create, publish or update, the ERP reads the product (Get product) and shows the status and the variant `connectionStatus`.
- AC2: polling stops at `active`, `publishing_error` or `review_failed`. Polling has a time limit and shows "unknown" after it.
- AC3: `publishing_error` and `review_failed` show the Gelato message and are visible on the product page.
- AC4: a store-level error (store blocked) shows as an error, not as "in progress".

**US-5 Publish (explicit).** As owner, I publish the draft when I decide.
- AC1: publish is a separate button, with a confirm step that says the product becomes visible at Gelato.
- AC2: publish requires a passing pre-check run again (US-2) and status `created`.
- AC3: publish is never triggered by create, by update, or by any link verification.
- AC4: publish sends `isVisibleInTheOnlineStore` as set by the owner `[default pending]`. Status moves through `publishing` to `active` (US-4).
- AC5: a retry after `publishing_error` is allowed by the owner only, after the Gelato message is read.

**US-6 Update product.** As owner, I push ERP changes (title, description, images) to Gelato.
- AC1: update is manual (button). No automatic sync on save.
- AC2: the ERP sends the full product body (read Get product, merge ERP fields, then PUT), so no omitted field is cleared by mistake.
- AC3: the update checks the ERP `version` (optimistic lock). A stale version is rejected.
- AC4: update does not change prices (price is out of scope, D6), paper, or productUid. A change of productUid blocks update and requires a new link decision.
- AC5: after update, status is read again (US-4).
- AC6: updating a published product shows that the live product changes at once `[confirm]`.

**US-7 Disconnect.** As owner, I stop Gelato from producing this product's variants without deleting the Gelato product.
- AC1: requires a confirm step and shows the open orders for the product's variants (D5). Blocked if any order is in production (states `submitted` to `printed`) unless the owner accepts the risk `[default pending]`.
- AC2: on success, ERP link status shows "not connected at Gelato" and the variant is no longer sellable (readiness gap `link_not_verified` or a new gap `gelato_not_connected`) `[new gap, approval]`.
- AC3: ERP keeps the Gelato IDs. Reconnect is a separate action (if Gelato offers it `[confirm]`).
- AC4: disconnect is logged with the owner ID and time.

**US-8 Delete.** As owner, I remove the Gelato product.
- AC1: delete is allowed only if no order is open for its variants and the product is not published, unless the owner confirms the impact (D4, D5).
- AC2: after Gelato delete, the ERP does not delete the ERP product or history. Links are set to `retired` (existing rule: retired blocks sale). Gelato IDs are kept for audit.
- AC3: if Gelato returns 200 with the "Cant delete product." body, the ERP reads the product again and does not mark it deleted until Gelato returns 404.
- AC4: a deleted product can be created again from a template (new Gelato ID, new links), and the old links stay retired.

**US-9 Failure and retry (all actions).**
- AC1: reads (get, list, template) retry up to 3 times with a deadline `[default pending]`.
- AC2: writes (create, update, publish, disconnect, delete) are never retried automatically. Owner retries by hand after checking status.
- AC3: each write is recorded (action, actor, time, result) without keys, full recipient data or signed URLs.
- AC4: 429 stops the batch and shows a message. No loop.
- AC5: a failed write leaves ERP state unchanged or in a clearly marked intermediate state.

## 6. Manual by design

- Verify link (`verified_by`).
- Set price in EUR and destination.
- Print file (upload and register), file check.
- Create and rename templates in Gelato (new paper or placeholder name).
- Decide sellable markets and paper options.
- Any order test: draft only (owner rule).
- Publish and delete on the real store: owner approves each time.

## 7. Critical zones (CLAUDE.md §4)

| Zone | Touched | Why |
|---|---|---|
| Envio à Gelato | Yes | Gelato `productUid` written to `pod_variant_links` is the product that prints. Wrong UID = wrong paper printed. |
| Checkout / preço | Only if price is synced (D6) | Store price would be a money value. Default: not synced. |
| Webhook Gelato | No (MVP polling) | Store webhooks would be a new inbound path. Critical if added. |
| Dados do cliente | No | No customer data. |
| Reembolso / disputa | No | |
| Faturação fiscal | No | |

Classification: critical (touches the productUid used at send). Review: `code-reviewer`, `ecommerce-integrations`, `data-integrity-auditor`. Add `security-analyst` for the new Gelato endpoints, the API key path and the new actions. `financial-auditor` only if D6 changes to sync price.

## 8. Data (proposal, needs approval)

- New table or columns for the store product: ERP product, store ID, Gelato product ID, template ID, status, last error, version, timestamps. `[SCHEMA — needs approval]`
- Variant mapping: reuse `pod_variant_links.product_uid`, add Gelato variant ID. `[SCHEMA — needs approval]`
- No change to `payments`, `pod_orders` or webhook tables.
- Migration in `supabase/migrations/`, new file only.

## 9. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Uncoated 200 gsm template used for CF 250 g variants | Wrong paper printed or refund | D1; block at pre-check (US-2 AC3) |
| Template area bigger than plan spec (bleed) | Blurred or cropped print, or file rejected | DPI and bleed decision before any file check; template area is the reference |
| Disconnect or delete while orders open | Orders stop at Gelato or fail | US-7 AC1, US-8 AC1 block; D5 |
| PUT clears fields | Lost description, variants | Read-merge-write (US-6 AC2) |
| Create timeout creates a duplicate | Two Gelato products | No auto retry; check by external ID `[confirm externalId filter]` |
| Publish makes product live at once | Public visibility without review | Explicit publish, owner approval (US-5) |
| Delete returns 200 without deleting | False "deleted" state | US-8 AC3 |
| Presigned preview URL stored | Expired or leaked link | Never store (fact above) |
| Gelato rate limits unknown | Failed batches | One product at a time; stop on 429 `[confirm numbers]` |
| Test on real store | Real product active or deleted | Owner approves each publish/delete; draft orders only |
| Placeholder name not matching | Image rejected | Stable name in new templates (D3) |

## 10. Decisions pending owner

Each row gives my recommended default. None is approved.

| # | Decision | Recommended default | Why |
|---|---|---|---|
| D1 | Paper mismatch: template is 200 gsm uncoated, ERP sells Couché Fosco 250 g (73 of 75 print variants) | Do not link CF 250 g variants to the uncoated template. Create a coated 250 gsm A4 and A5 template in Gelato (manual), or change the ERP paper (commercial decision). | Wrong paper at print is a refund and quality risk. |
| D2 | One ERP variant vs many per Gelato variant | 1:1: one ERP variant links to one Gelato variant and `productUid`. No shared links. | Keeps send and stock traceable. |
| D3 | Placeholder name (`38.sao-bento-station-1.png` copied from a sample) | Use a stable name in new templates, such as `artwork`. Do not rename the existing template via API. `[confirm name rule]` | Name is a template fact; renaming is a Gelato dashboard change. |
| D4 | Delete semantics: Gelato only, or also unlink in ERP | Delete at Gelato and set ERP links `retired`; keep ERP product and history; Gelato IDs kept for audit. | ERP history must not depend on Gelato. |
| D5 | Published product (or any product) with open orders: disconnect or delete | Block when orders are open for its variants, until they close. Owner override needs a reason and is logged. Gelato effect on `productUid` orders `[confirm]`. | Disconnect stops production for those variants. |
| D6 | Price in Gelato store | Not synced in MVP. ERP price stays the only price. Any sync needs `financial-auditor`. `[confirm if publish needs a store price]` | Two price sources cause errors. |
| D7 | Description required? Language of title and description sent | Description recommended, not required. Send ERP text as stored (store copy pt-PT per owner notes; confirm). | Gelato store is customer-facing. |
| D8 | Publish visibility (`isVisibleInTheOnlineStore`) | Default `true` only when the owner confirms the Gelato storefront is used. | Site does not read Gelato store. |
| D9 | Image update after create | Out of MVP; changing the image means a template or placeholder change. `[confirm image update endpoint]` | Unverified endpoint. |
| D10 | Status source | Polling (MVP). Store webhooks later, as a separate critical item. | Avoids new inbound path now. |

## 11. Open [confirm] items

- Create-from-template response: are variants returned with `productUid` and `connectionStatus` at once?
- Are `externalId` and a filter on list supported for lookup after timeout?
- Store-level publish with no external platform: active at once for this store.
- Gelato effect of disconnect on orders placed by `productUid`.
- Rate limits and error codes for the ecommerce host.
- Same API key works on `ecommerce.gelatoapis.com` as for orders (no new secret).
- Image update and placeholder name rule.
- Whether status `publishing_queued` and `review_failed` appear as listed.
