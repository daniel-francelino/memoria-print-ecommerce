# Gelato store sync: architecture and work packages

Status: design proposal, revised 2026-12-07 with owner decisions D1-D10 (section 0). No code, SQL or external call made. Input: `gelato-store-sync-product.md` (stories US-n, decisions D1-D10), `docs/gelato/gelato-ecommerce-api.md`, existing `src/lib/shared/pod/*`, `src/lib/erp/pod/*`. `[confirm]` = unverified. `[SCHEMA]` = needs owner approval. Critical zone: Envio à Gelato (the template `productUid` lands in `pod_variant_links`).

## 0. Decisions made here (override or accept)

1. Permission keys are two-segment: `pod.store_manage`, `pod.store_publish` (not `pod.store.manage`). `check-consistency.mjs` and the SQL `has_action` regexes only match `[a-z_]+\.[a-z_]+`; three segments would be silently unchecked. TS: `Action.Pod.StoreManage`, `Action.Pod.StorePublish`. Neither is assigned to any role.
2. Create, disconnect and delete need `pod.store_manage` AND `pod.link` (they write links, same pattern as `pod_record_quote`). Update needs `pod.store_manage`. Publish needs `pod.store_publish` only. Reads need `pod.view`.
3. Store ID is server-only `GELATO_STORE_ID`, read in `provider-factory.server.ts`. Never sent by the browser.
4. Description sent to Gelato = ERP `products.description` (plain text, max 2000, pt-PT as stored, D7) escaped and wrapped in `<p>`. No rich text, so no HTML sanitiser dependency. The rich `site_product_listings.description` is out of MVP. Empty description is a warning, not a blocker; it is sent as `""` and, if Gelato rejects that `[confirm]`, as `<p></p>`; if still rejected it becomes a blocker (`description_empty`).
5. Store product state is a new ERP lifecycle (section 3) with the Gelato raw status mirrored beside it. Main status source is the Gelato store-product webhook (D10, section 3.5); polling/refresh is only reconcile and fallback, never a server loop.
6. Idempotency: Gelato create-from-template has no `externalId` field in the docs `[confirm]`. Use a correlation tag in `tags` (`mp-<12 hex of row id>`), always resent on PUT. Reconcile by listing products and matching the tag.
7. Known templates: a constant (section 6), template content always read live.
8. Disconnect and delete first move ERP links to `draft` (fail closed: variant stops being sellable before Gelato is called). Delete confirmed in Gelato moves links to `retired`.
9. Owner decisions applied:
   - D1: only variants whose ERP paper equals the template paper can be linked; the `paper_mismatch` blocker stays as the guard. The owner changes ERP catalog data (variant paper) to follow the Gelato template; the only code touch is `POD_PAPER_MAPPING` in `option-mapping.ts` (WP4) once the owner supplies the new paper names.
   - D2 1:1 and D4 (delete in Gelato, links `retired`, history kept) and D5 (open orders block disconnect and delete unless the owner overrides with a reason) as designed.
   - D3: placeholder renamed by the owner; still read live from Get template, never in code.
   - D6: no price sync, nothing sent or stored about price; site pricing is independent.
   - D8: publish always sends `isVisibleInTheOnlineStore = false` (constant `GELATO_PUBLISH_VISIBLE = false`, no UI switch, not an input).
   - D9: no image update in Gelato; ERP only flags "needs update in Gelato" (section 3.6). Owner requirement: the create modal asks for Template ID AND which product image is the print artwork (an ERP product has up to 10 images); the chosen `media_versions.id` is stored and is the reference for the D9 image flag (sections 3.6, 4.2, 4.3, 5).
   - D10: Gelato webhook is the main status source now (section 3.5).
10. Pre-check image size: `ceil(mm / 25.4 * 300)` on the placeholder area. A4 template: 2575 x 3642 px (area 218 x 308.29 mm). DPI is a constant, `[DPI decision pending]` (default 300).

## 1. Provider extension (`src/lib/shared/pod`)

### 1.1 Types (`types.ts`)

```ts
export const PodStoreProductStatus = { Created: "created", PublishingQueued: "publishing_queued",
  Publishing: "publishing", PublishingError: "publishing_error", ReviewFailed: "review_failed",
  Active: "active", Unknown: "unknown" } as const;
export const PodStoreConnection = { Created: "created", Connected: "connected",
  NotConnected: "not_connected", Ignored: "ignored", Unknown: "unknown" } as const;

export type PodTemplatePlaceholder = { name: string; printArea: string | null; widthMm: number; heightMm: number };
export type PodTemplateVariant = { id: string; title: string; productUid: string;
  options: { name: string; value: string }[]; placeholders: PodTemplatePlaceholder[] };
export type PodTemplate = { id: string; name: string; title: string; variants: PodTemplateVariant[] };

export type PodStoreVariant = { id: string; title: string; productUid: string;
  connection: PodStoreConnection; externalId: string | null };
export type PodStoreProduct = { id: string; storeId: string; externalId: string | null; title: string;
  descriptionHtml: string; status: PodStoreProductStatus; publishingErrorCode: string | null;
  tags: string[]; variants: PodStoreVariant[]; updatedAt: string | null };

export type PodStoreCreateInput = { templateId: string; title: string; descriptionHtml: string;
  tags: string[]; variants: { templateVariantId: string; placeholders: { name: string; fileUrl: string }[] }[] };
export type PodStoreUpdateInput = { title: string; descriptionHtml: string; tags: string[] };

export type PodStoreCreateResult =
  | { kind: "created"; product: PodStoreProduct }
  | { kind: "unknown_outcome"; reason: string };
export type PodStoreLookup =
  | { kind: "found"; product: PodStoreProduct }
  | { kind: "none_confirmed" }
  | { kind: "inconclusive"; reason: string };
export type PodStoreDeleteResult =
  | { kind: "deleted" }
  | { kind: "pending" }
  | { kind: "not_applied"; reason: string };
```

`PodStoreProduct` omits `previewUrl` (presigned, 24 h, never stored). `publishProduct` is not an input: the adapter always sends `false` on create (US-3 AC1); visibility is only a publish argument. Raw unknown fields are kept inside the adapter (section 1.4), not in the neutral type.

### 1.2 Interface (`provider.ts`), all optional like `searchProducts?`

```ts
getTemplate?(templateId: string): Promise<PodTemplate>;
createStoreProductFromTemplate?(input: PodStoreCreateInput): Promise<PodStoreCreateResult>;
getStoreProduct?(productId: string): Promise<PodStoreProduct>;
findStoreProductByTag?(tag: string): Promise<PodStoreLookup>;
updateStoreProduct?(productId: string, patch: PodStoreUpdateInput): Promise<PodStoreProduct>;
publishStoreProduct?(productId: string, options: { visible: boolean }): Promise<PodStoreProduct>;
disconnectStoreProduct?(productId: string): Promise<PodStoreProduct>;
deleteStoreProduct?(productId: string): Promise<PodStoreDeleteResult>;
```

The ERP calls a method only after checking it exists; absence is `PodErrorCode.NotConfigured` (new code, retryable false) at the server-function layer.

### 1.3 Endpoints (`gelato/endpoints.ts`)

```ts
export const GELATO_ECOMMERCE_BASE_URL = "https://ecommerce.gelatoapis.com/v1";
export const GELATO_TEMPLATE_PATH = "/templates/{templateId}";
export const GELATO_STORE_PRODUCTS_PATH = "/stores/{storeId}/products";
export const GELATO_STORE_CREATE_FROM_TEMPLATE_PATH = "/stores/{storeId}/products:create-from-template";
export const GELATO_STORE_PRODUCT_PATH = "/stores/{storeId}/products/{productId}";
export const GELATO_STORE_PUBLISH_PATH = "/stores/{storeId}/products/{productId}:publish";
export const GELATO_STORE_DISCONNECT_PATH = "/stores/{storeId}/products/{productId}:disconnect";
export const GELATO_STORE_LIST_PAGE_SIZE = 100;
export const GELATO_STORE_LIST_MAX_PAGES = 5;
export const GELATO_CORRELATION_TAG_PREFIX = "mp-";
export const GELATO_DELETE_FAILURE_BODY = "Cant delete product.";
```

Plus placeholder constants (`{templateId}`, `{storeId}`, `{productId}`). `GelatoConfig` gains `storeId?: string`. Every id interpolated into a path is checked against `^[A-Za-z0-9_-]{1,100}$` and `encodeURIComponent`-ed (same as `orderUrl`). The existing `request()` is reused (same API key header, timeout, JSON parse) `[confirm same key works on the ecommerce host]`. List uses query-string paging `[confirm; docs show a GET with a body]`.

### 1.4 Schemas and mapping (`gelato/schemas.ts`, `mapping.ts`)

- Schemas (all `.passthrough()`, tolerant optional fields as in `gelatoProductSchema`): `gelatoTemplateSchema`, `gelatoStoreProductSchema` (`id`, `storeId`, `title`, `status`, `variants[]` with `connectionStatus`, `productUid`, `externalId`), `gelatoStoreProductListSchema` (`{ products: unknown[] }`, items parsed one by one like `searchProducts`), `gelatoDeleteResponseSchema`. Unknown status strings map to `Unknown`, never throw.
- Mapping: `mapTemplate`, `mapStoreProduct`, `buildCreateFromTemplateRequest` (forces `publishProduct: false`, `isVisibleInTheOnlineStore: false`, `salesChannels: ["web"]`, `fitMethod` omitted so default `slice`), `buildUpdateBody(current: raw, patch)`.
- `buildUpdateBody` (PUT-replace safety): starts from the raw Get product object, deletes read-only keys (`id, storeId, status, previewUrl, externalPreviewUrl, externalThumbnailUrl, publishingErrorCode, publishedAt, createdAt, updatedAt, variants`), overlays `title`, `description`, `tags` (tags always include the correlation tag already present, verified before send), and leaves everything else (`externalId`, `productVariantOptions`, `productType`, `vendor`, `collectionsIds`, `templateName`, `personalizationSettings`, `productVariantAttributes`) exactly as read. The adapter does Get then PUT inside `updateStoreProduct`; the ERP never builds a PUT body. If the Get fails, no PUT. Whether PUT touches variants is `[confirm]`.
- Writes use `request()` (no retry). Reads use `idempotentRequest()`. Create returns `unknown_outcome` on timeout/network/5xx/429 and on `GELATO_CREATE_AMBIGUOUS_STATUSES`, throws on definite 400/401/403 (same split as `createOrder`).
- Delete: status 200 with body string equal to `GELATO_DELETE_FAILURE_BODY` => `not_applied`. Otherwise after the DELETE the adapter calls Get: 404 => `deleted`; product still there => `pending` (queued) `[confirm queue delay]`. A bare 200 is never `deleted`.
- `findStoreProductByTag`: pages through list (max `GELATO_STORE_LIST_MAX_PAGES` x 100), matches `tags` containing the tag. More than one match => `PodErrorCode.MultipleOrders`-style error (add `MultipleProducts`). No match and all pages read => `none_confirmed` only if `GelatoUnconfirmed.StoreListTagFilter` is true (new flag, false until the spike confirms tags are returned on list); otherwise `inconclusive`. Same discipline as `findOrderByReference`.

### 1.5 Fake provider (`fake/index.ts`) and contract tests

- In-memory `stores` map seeded with fixture template `fake-template-a4` (1 variant, productUid fixture, one placeholder `fake-placeholder`, 218 x 308.29 mm) mirroring the real facts.
- Implements all eight methods with the same state machine (created -> publishing -> active, disconnect sets variants `not_connected`, delete 404 on later Get).
- New `FakeFailure` values: `StoreCreateLostResponse` (created remotely, response lost), `StoreCreateRejected`, `StoreDeleteNotApplied`, `StoreDeleteQueued`, `StorePublishError`, `StoreListTagIgnored`.
- `contract.test.ts`: new `describe.each(adapters)("pod store contract")` (Gelato adapter driven by a fake `fetch` routed on the ecommerce host + fake). Scenarios in section 8.

## 2. Data model `[SCHEMA]`

Migrations (latest existing is `20270207000100_site_product_description.sql`; new files only):

| File | Content |
|---|---|
| `20270208000100_pod_store_actions.sql` | `insert into public.actions` for `pod.store_manage` (requires `{pod.view,pod.link}`) and `pod.store_publish` (requires `{pod.store_manage}`), `on conflict do nothing` |
| `20270208000200_pod_store_tables.sql` | tables, indexes, triggers, RLS, grants |
| `20270208000300_pod_store_create.sql` | create-side functions |
| `20270208000400_pod_store_lifecycle.sql` | publish/update/disconnect/delete/refresh functions |

### 2.1 `pod_store_products`

Columns: `id uuid pk`, `product_id uuid not null -> products (restrict)`, `provider text not null default 'gelato' -> pod_providers`, `store_id text not null` (copied from env at begin, regex `^[A-Za-z0-9_-]{1,100}$`), `template_id text not null`, `placeholder_name text not null` (read from Get template at create, audit only), `image_version_id uuid not null -> media_versions (restrict)` (the exact image version the owner chose as artwork and that was sent; the pushed-image reference for the D9 flag; must belong to the product's `product_images` when chosen), `pushed_title text`, `pushed_description_hash text` (sha256 of the description HTML last sent), `correlation_tag text not null unique`, `gelato_product_id text` (null until created), `state text not null`, `op text` + `op_lease_expires_at timestamptz` (in-flight marker, `check ((op is null) = (op_lease_expires_at is null))`, same idea as `pod_orders.submitting`), `gelato_status text`, `links_synced boolean not null default false`, `pushed_at timestamptz` (last accepted create/update), `last_observed_at timestamptz`, `last_webhook_at timestamptz`, `last_error_code text`, `last_error text` (<=300, sanitised), `version int not null default 1`, `created_at`, `updated_at`, `created_by`, `updated_by`.

Constraints:
- `state in (creating, create_unknown, create_failed, draft, publishing, active, publish_failed, disconnected, deleting, deleted)`.
- `gelato_product_id is not null` for every state except `creating`, `create_unknown`, `create_failed`.
- Unique `(provider, store_id, gelato_product_id)` where not null.
- Unique `(product_id, template_id)` where `state not in ('create_failed','deleted')` (US-2 AC4: no duplicate live product per ERP product and template). Several templates per ERP product are allowed (A4 and A5 templates), each its own Gelato product.

### 2.2 `pod_store_variants` (mapping, D2 1:1)

`id`, `store_product_id -> pod_store_products (restrict)`, `variant_id -> product_variants (restrict)`, `link_id -> pod_variant_links` (null until linked), `template_variant_id text not null`, `expected_product_uid text not null` (from Get template at begin), `gelato_variant_id text`, `product_uid text` (from the Gelato response only), `connection_status text` (`pending, created, connected, not_connected, ignored, unknown`), `version`, timestamps. Unique `(store_product_id, variant_id)`, unique `(store_product_id, template_variant_id)`, unique `gelato_variant_id` where not null. Check `product_uid is null or product_uid = expected_product_uid` (hard stop for a wrong paper: a response that disagrees with the template is `store_uid_mismatch`).

### 2.3 `pod_store_events` (append-only audit)

`id bigint identity`, `store_product_id`, `action text` (`create, link, refresh, reconcile, webhook, publish, update, disconnect, delete, override, ack_image`), `from_state`, `to_state`, `outcome text` (`ok, failed, unknown`), `code text <= 80`, `reason text` (3..300, override and manual-resolve reasons), `gelato_status text`, `actor_id uuid default auth.uid()`, `created_at`. Triggers `pod_block_change` (update/delete) and truncate block, as `pod_cost_quotes`. Never stores keys, signed URLs, previewUrl, customer data.

### 2.4 Relation to links and the snapshot

- `pod_variant_links` stays the sale source of truth. A store variant row points at a link; the link `product_uid` is written only from the Gelato response (`pod_store_variants.product_uid`) through `pod_link_variant`, which already (20270206000100) ignores `provider_snapshot` in `spec` and refuses a uid change when a price is active (`price_active_exists`). New links are `draft`; verification, destinations, price, print file stay manual.
- The existing `provider_snapshot` (from `inspectPodProduct`/`prepareLinkSpec`) is produced by the existing link flow, not by this feature. After `pod_store_link_variants`, the UI offers the existing "inspect" action; no change to it.
- `spec` is passed as the current link spec (or `{}` for a new link). Print spec prefill from the template area stays with `file-spec-prefill.ts` (manual, out of scope).
- No change to `pod_orders`, payments, webhooks, `pod_set_link_status`, purchasability SQL, or the site. Follow-up (not in MVP): make `pod_set_link_status(..., 'verified')` require a live store product for store-linked variants.

### 2.5 SQL functions (all `security definer set search_path = public`, `has_action` first line, `version` checked, errors via `raise exception '<code>'`)

| Function | Perm | Does |
|---|---|---|
| `pod_store_begin_create(p_product uuid, p_template_id text, p_store_id text, p_placeholder text, p_image_version uuid, p_mapping jsonb) returns table(id uuid, version int, correlation_tag text)` | manage + link | `p_image_version` must exist in `product_images` for `p_product` and be jpeg/png else `setting_invalid` (px check is done by the server function; SQL does not trust the client); validates supply external, no other live row for (product, template), each variant not already linked to another uid (or same uid), inserts row `creating` + variants (`pending`), sets `op='create'` lease 5 min, event |
| `pod_store_record_create(p_id uuid, p_version int, p_gelato_product_id text, p_gelato_status text, p_title text, p_description_hash text, p_variants jsonb)` | manage | `creating`/`create_unknown` -> `draft` (or mapped status); fills gelato ids; checks each response `productUid = expected_product_uid` else sets `last_error_code='store_uid_mismatch'` and raises; clears op; event |
| `pod_store_mark_create_failed(p_id uuid, p_version int, p_unknown boolean, p_code text, p_reason text)` | manage | -> `create_unknown` or `create_failed`; `create_unknown -> create_failed` requires `p_reason` (owner confirmed absence in Gelato); event |
| `pod_store_link_variants(p_id uuid, p_version int)` | manage + link | per variant calls `pod_link_variant`, sets `link_id`, `links_synced = true`; idempotent, safe to repeat; separate step so a link failure never loses the Gelato ids |
| `pod_store_begin_action(p_id uuid, p_version int, p_action text, p_reason text)` | per action (publish -> `pod.store_publish`; update -> manage; disconnect/delete -> manage + link) | checks allowed from-state (2.6), `op` free or lease expired (`store_in_flight`), `links_synced` for publish; for disconnect/delete: open-orders gate (3.4) and sets mapped links to `draft` via `pod_set_link_status` (verified -> draft is allowed); sets `op`, lease 2 min; event |
| `pod_store_record_remote(p_id uuid, p_version int, p_gelato_status text, p_error_code text, p_variants jsonb, p_observed_at timestamptz, p_source text)` (`p_source` in `refresh, webhook, reconcile, action`; the single place every status observation enters) | manage | applies a Gelato observation using the transition table; never moves backward; updates per-variant connection; ignores observations older than `last_observed_at`; clears `op` when the operation outcome is known; never sets pushed fields |
| `pod_store_finish_action(p_id uuid, p_version int, p_action text, p_outcome text, p_code text)` | manage | clears `op` on failure/unknown with code, event |
| `pod_store_record_update(p_id uuid, p_version int, p_title text, p_description_hash text)` | manage | after a successful PUT: sets pushed title/hash/`pushed_at`; event |
| `pod_store_ack_image(p_id uuid, p_version int, p_image_version uuid, p_reason text)` | manage | owner states the artwork was changed manually in Gelato to this ERP image: `image_version_id` := `p_image_version` (must be in the product's `product_images`, jpeg/png); event with reason |
| `pod_store_webhook_apply(p_event uuid)` | service role only | webhook processor (section 3.5) |
| `pod_store_finish_delete(p_id uuid, p_version int)` | manage + link | only from `deleting`; sets `deleted`; links -> `retired` via `pod_set_link_status`; keeps Gelato ids |

RLS: select on the three tables with `has_action('pod.view')`; no insert/update/delete policy; delete/truncate blocked by triggers; `revoke all ... from public, anon`, `grant execute ... to authenticated` per function (pattern of `20261106000100_pod_links.sql`).

### 2.6 TS/SQL mirror for `check:consistency`

- TS constants in `src/lib/erp/pod/store/types.ts`: `PodStoreState`, `PodStoreOp`, `PodStoreConnection` (ERP side, includes `pending`), `PodStoreEventAction`, `PodStoreOutcome`, each `{...} as const` (the script parses `export const X = {...} as const`).
- Add to `CHECKED_COLUMNS` in `scripts/check-consistency.mjs`: `["pod_store_products","state","PodStoreState"]`, `["pod_store_products","op","PodStoreOp"]`, `["pod_store_variants","connection_status","PodStoreConnection"]`, `["pod_store_events","action","PodStoreEventAction"]`, `["pod_store_events","outcome","PodStoreOutcome"]`.
- New SQL error codes need messages in `src/lib/shared/auth/errors.ts`: `store_not_found`, `store_state_invalid`, `store_in_flight`, `store_duplicate`, `store_uid_mismatch`, `store_open_orders`, `store_links_pending`. Reused: `forbidden`, `version_conflict`, `setting_invalid`, `variant_not_found`, `price_active_exists`, `pod_link_not_found`.
- Actions: `src/lib/shared/auth/actions.ts` `Pod.StoreManage`, `Pod.StorePublish`; update `docs/fundacoes/roles-and-actions.md`.
- Transition table duplicated as TS `STORE_TRANSITIONS` (pure, tested) and enforced in SQL; a unit test lists every pair.
- `npm run db:types` after the migrations are applied.

## 3. State machine and lifecycle

### 3.1 States and allowed transitions (SQL-enforced)

```
(none) -> creating
creating -> draft | create_unknown | create_failed
create_unknown -> draft (reconcile found) | create_failed (confirmed none, reason required)
draft -> publishing | disconnected | deleting          (update keeps draft)
publishing -> active | publish_failed                  (observed)
publish_failed -> publishing (retry) | disconnected | deleting
active -> publish_failed (later review failure) | disconnected | deleting   (update keeps active)
disconnected -> deleting
deleting -> deleted                                    (only after Get = 404)
create_failed, deleted: terminal
```

Never backward: a remote `created` observed while ERP is `active` is stored as `last_error_code='remote_drift'` with an event, state unchanged. `active` observed with all variants `not_connected` => `disconnected`. Reconnect is not in MVP `[confirm Gelato reconnect]`. `deleting` that Gelato did not apply stays `deleting` with `last_error_code='delete_not_applied'`; owner retries delete; it never falls back to a live state.

A `store_product_deleted` webhook for a row in any live state is accepted as evidence only after the Get returns 404; then state `deleted` and links `retired` (also when the delete was made in the Gelato dashboard: an out-of-band delete never leaves a sellable link). Gelato status map: `created`->`draft`, `publishing_queued|publishing`->`publishing`, `active`->`active`, `publishing_error|review_failed`->`publish_failed` (raw value kept in `gelato_status`).

### 3.2 Flows (server orchestration in pure `lifecycle.ts` with injected provider and savers, like `group-link.ts`/`send.ts`)

Create:
1. Auth, env store ID, provider with `getTemplate`.
2. Pre-checks (section 4.3). Any blocker => return issues, no write, no Gelato call.
3. `pod_store_begin_create` (row `creating`, tag fixed in DB before any external write).
4. Sign image URL (4.2). Call `createStoreProductFromTemplate` with `tags=[tag]`.
5. `created` => `pod_store_record_create` (IDs come from the response, never the request) then `pod_store_link_variants` (failure leaves `links_synced=false`; UI shows "Vincular variações" retry). `unknown_outcome` => `pod_store_mark_create_failed(unknown=true)`. Thrown definite error => `mark_create_failed(unknown=false)`.
6. Never retried automatically.

Reconcile (button "Verificar na Gelato", also offered when `op` lease expired): for `create_unknown`/`creating`: `findStoreProductByTag`. `found` => `record_create` then link; `none_confirmed` => stays unknown until owner confirms (reason) => `create_failed`; `inconclusive` => message "confirme no painel da Gelato". Retry after `create_failed` = new row, new tag. A `create_unknown` row blocks a new create (unique index) so a duplicate cannot be made by accident.

Refresh (fallback): `getStoreProduct` then `pod_store_record_remote(source=refresh)`, on the button "Atualizar estado" and on "Verificar na Gelato". The UI refetches only the DB view (cheap) every 5 s while `op` is set or state is `creating`/`publishing`/`deleting`, for at most 2 min (`GELATO_STORE_VIEW_REFETCH_MS`, `GELATO_STORE_VIEW_REFETCH_DEADLINE_MS`); after the deadline it shows "sem confirmação da Gelato, verificar" and the owner presses refresh. The server never loops on Gelato. A blocked store gives `publishing_error` at once and shows as error (US-4 AC4).

Publish: precheck rerun, `begin_action(publish)` (needs `draft` or `publish_failed`, links synced), `publishStoreProduct(id, {visible: GELATO_PUBLISH_VISIBLE})` (always false, D8), `record_remote` with the response, then poll. Not triggered by anything else.

Update: `begin_action(update)`; adapter Get -> verify variant `productUid`s equal `pod_store_variants.product_uid` (mismatch => block, AC6.4) -> merge -> PUT; on success `record_remote` then `pod_store_record_update` (new pushed title/hash). Only explicit button. Stale `version` rejected. Warn in the confirm dialog if remote `updatedAt` is newer than `last_observed_at` (edited in Gelato; the push overwrites). The image is never sent on update (D9); the PUT keeps variants and images as read.

Disconnect: `begin_action` (open-orders gate, links -> draft), `disconnectStoreProduct`, `record_remote`; success => `disconnected`. Failure keeps links `draft` and state unchanged (fail closed).

Delete: `begin_action` (state not `active`/published unless owner confirmed, open-orders gate, links -> draft; state `deleting`), `deleteStoreProduct`: `deleted` => `finish_delete`; `pending` => poll Get until 404 within deadline then `finish_delete`; `not_applied` => stay `deleting`, error shown. "Re-read before marking deleted" is a rule inside the adapter result and in SQL (`finish_delete` is called only by the server after a 404).

### 3.5 Gelato store-product webhook (D10, critical-zone inbound path)

What `docs/gelato/gelato-webhooks.md` gives: events `store_product_created` (`spc_`), `store_product_updated` (`spu_`, fires on update AND publish), `store_product_deleted` (`spd_`), each with a unique event `id` and `storeProductId`; created/updated carry the full product (Get product shape, incl. `status`, `variants[].connectionStatus`, `publishingErrorCode`, `storeId`); deleted carries only `id`, `event`, `storeProductId`. Delivery: POST JSON, any 2xx is success, 3 attempts 5 s apart, then the event is lost. Gaps `[confirm]`: the doc describes no authenticity mechanism (no signature or secret); whether the portal lets us set a custom header; whether one webhook URL receives order and store events or events are subscribed separately; whether `livemode` is present on store events; whether `status` transitions (`publishing` to `active`) each emit `store_product_updated`; delivery order is not guaranteed.

Design (reuse the order webhook path, same route `src/routes/api/webhooks/gelato.ts`, `handleGelatoWebhook`, `ingestPodWebhook`, `pod_events` inbox):
- Authenticity: the existing shared-secret header check (`createSharedSecretVerifier`, `x-gelato-webhook-secret`, secret `[confirm env name in resolvePodWebhookConfig]`, constant-time compare, 32+ chars). No new secret or route. If WP0 shows the portal cannot send the header for store events, stop: the fallback is not an unauthenticated endpoint; keep refresh-only and the authenticity gap becomes the owner's blocker. Defence in depth: payload `storeId` must equal `GELATO_STORE_ID` else the event is `ignored`.
- Trigger, not truth (same rule as `confirmPodEvent`): the webhook body is never trusted for state. The processor re-reads the product with `getStoreProduct(storeProductId)` and applies that response through `pod_store_record_remote(source=webhook)`. This also makes out-of-order and duplicate deliveries harmless and gives idempotence.
- Ingest: extend `normalizeGelatoEvent` (`webhook/normalize.ts`) to accept `store_product_*` types and carry `storeProductId` and `storeId` into `toInboxPayload` (payload kept small, <= 8192 bytes: only ids and event type, never title, description, previewUrl). The event row is stored in `pod_events` with unique `(provider, event_id)` BEFORE any processing; a replay returns 200 `already_handled`. Missing `id` falls back to the existing hash id.
- Process: new SQL `pod_store_event_process(p_event uuid)` (service role, added to `ServiceRpc` allowlist plus revoke/grant block, as `check-consistency` requires) dispatched by event type in the existing processor path; order events are untouched. Steps: find row by `gelato_product_id = storeProductId`. Found: mark `processing`, the server calls Get, then `record_remote`; 404 on Get => `store_product_deleted` path (deleted evidence). Not found yet (event beat `record_create`, or product created elsewhere): if the Get response carries our correlation tag, adopt it into a matching `create_unknown`/`creating` row via `record_create`; otherwise leave the event `failed` with `next_attempt_at` so the existing sweep retries; after the retry cap mark `ignored` (product not managed by the ERP). Unknown store products are never created in the ERP (no import, reverse sync out of scope).
- Response: 2xx as soon as the event is stored; processing inline with the same short confirm timeout (`POD_CONFIRM_INLINE_TIMEOUT_MS`); anything slower is left to the sweep. Non-2xx only for auth/shape/inbox failures (so Gelato retries only when nothing was stored).
- State machine: `record_remote` is the only writer of observed state and applies section 3.1: never backward, older `p_observed_at` ignored, `remote_drift` recorded as event. The `op` lease is cleared when the observed status matches the pending operation.
- Echo: our own update/publish/create produce webhooks; they are processed like any event (idempotent re-read).
- Observability: events table row (`action = webhook`), `last_webhook_at`, existing `pod_events` alert sweep covers stuck/failed store events (reprocess tool works since the row is in `pod_events`).
- Fallback: refresh and reconcile stay, because delivery is 3 short attempts and then lost.

### 3.6 "Needs update in Gelato" flag (D9)

Derived, never a state, so it cannot regress the machine and needs no hook in the product edit code. Computed in `getStoreProductView` by comparing the current ERP values with what was last pushed:
- `title`: `products.name` differs from `pushed_title`.
- `description`: sha256 of `descriptionToHtml(products.description)` differs from `pushed_description_hash`.
- `image`: the chosen `pod_store_products.image_version_id` is no longer attached to the product (`product_images` row removed or replaced by a new version). Changing which image is primary does NOT set the flag, because the artwork is an explicit choice.
Result `{ needsUpdate: boolean, reasons: ("title"|"description"|"image")[] }`, shown as a badge "Precisa de atualização na Gelato" (only for live states, not `creating`, `create_failed`, `deleted`). Clearing: title/description reasons clear on "Enviar alterações" (`pod_store_record_update`). The image reason cannot be pushed (D9): the owner changes it in Gelato (or deletes and recreates) and then confirms with "Marquei a imagem na Gelato" (`pod_store_ack_image`, reason logged), which asks the owner to pick the ERP image now matching Gelato (it must pass the pre-check) and sets it as the reference. Tags/correlation tag are not part of the flag.

### 3.3 Partial failures

| Failure | Result |
|---|---|
| Timeout on create | `create_unknown`, tag in DB, reconcile available, no auto retry |
| Create OK, `record_create` fails | row stays `creating`/lease expires; reconcile by tag recovers; the Gelato product is never lost |
| Create OK, link step fails | state `draft`, `links_synced=false`, retry button; publish blocked |
| Response `productUid` differs from template | `store_uid_mismatch`, no link written, owner alerted; critical |
| Publish/disconnect/delete timeout | `op` lease expires, state unchanged, owner presses refresh (Get decides) |
| 429 | stop, message, no loop (US-9 AC4) |

### 3.4 Open orders (D5)

Gate inside `pod_store_begin_action` for `disconnect` and `delete`: open orders = `pod_orders.state in ('submitting','submitted','accepted','printed','cancel_requested')` joined `pod_order_items -> order_items.variant_id` in the store product variants. Any => `store_open_orders` unless `p_reason` (>=3 chars) is given; the override is logged as an event (`override`). `pending` orders are warned in the UI only. Whether disconnect also blocks orders placed by `productUid` is `[confirm]`; until confirmed the default block stands.

## 4. Server functions and checks

### 4.1 Files (`src/lib/erp/pod/store/`)

`types.ts` (constants, views, labels), `schemas.ts` (zod inputs), `templates.ts`, `description.ts`, `prechecks.ts` (pure), `transitions.ts` (pure), `lifecycle.ts` (orchestration), `store.functions.ts` (`createServerFn`), `store-provider.server.ts` is not needed: add `podStoreProviderFor(code, row)` to `provider-factory.server.ts` (reads `GELATO_API_KEY` and `GELATO_STORE_ID`; missing store ID => `PodResolutionError`, mapped to `NotConfigured`). `resolvePodProvider` is left untouched.

### 4.2 Functions (all `Result<...>` with `denied`/`fail` helpers, `logError` without secrets)

| Function | Method | Permission | Notes |
|---|---|---|---|
| `listGelatoTemplates()` | GET | `pod.view` | constant list |
| `listStoreImageCandidates({productId, templateId, templateVariantId})` | POST | `pod.store_manage` | one template read (or cached by the caller from `inspectGelatoTemplate`), then every `product_images` row of the product (max 10) evaluated by the pure `evaluateImageCandidate`; returns `{ versionId, role, thumbUrl (signed, short), mime, widthPx, heightPx, requiredWidthPx, requiredHeightPx, dpi, status: pass|fail|warn, reasons[] }[]`; no write, no Gelato write |
| `inspectGelatoTemplate({templateId})` | POST | `pod.store_manage` | `getTemplate`; returns variants, uids, placeholders, area |
| `runStorePrecheck({productId, templateId, mapping, imageVersionId})` | POST | `pod.store_manage` | pure checks + 1 template read + 1 `getProduct` per variant; no write |
| `createGelatoStoreProduct({productId, templateId, mapping, imageVersionId})` | POST | manage + link | flow 3.2 |
| `getStoreProductView({productId})` | GET | `pod.view` | DB only (rows, variants, last events) |
| `refreshStoreProduct({id})`, `reconcileStoreProduct({id, reason?})` | POST | manage | |
| `publishStoreProduct({id, version})` | POST | `pod.store_publish` | |
| `updateStoreProduct({id, version})` | POST | manage | content is read from the ERP server-side, never from the client |
| `disconnectStoreProduct({id, version, reason?})`, `deleteStoreProduct({id, version, reason?})` | POST | manage + link | |
| `linkStoreVariants({id, version})` | POST | manage + link | |
| `ackStoreImage({id, version, imageVersionId, reason})` | POST | manage | D9 flag clear |

Client input never carries title, description, URLs or Gelato IDs for create/update: the server reads title and description from `products`, image from `media_versions`, and IDs from rows. `templateId` is validated (`^[A-Za-z0-9_-]{1,100}$`).

Print image URL: reuse `print-url.server.ts`, add an optional `seconds` argument to `signPrintUrl(storageKey, seconds = POD_PRINT_URL_SECONDS)` and a constant `GELATO_STORE_FILE_URL_SECONDS = 24 * 3600` in `store/types.ts`. Source key = `media_versions.storage_key` (original, not thumb/display) of EXACTLY the chosen `imageVersionId`, re-read from the DB inside the server function and re-validated against `product_images` for this product (the browser sends only the version id, never a key or URL). `[confirm]` whether Gelato copies the file at create or fetches lazily (blocker for WP4: if lazy, a short-lived URL breaks later renders and the design must change; do not fall back to a permanent public URL without owner approval, AC4).

### 4.3 Pre-checks (`prechecks.ts`, pure; one issue per failure with field and fix, US-2 AC6)

`imageVersionId` is a required uuid in `runStorePrecheck` and `createGelatoStoreProduct` (zod `z.string().uuid()`); there is no server-side default image. The server loads the candidate itself (`product_images` join `media_versions`, same product) and runs the SAME `evaluateImageCandidate` used by the picker, so a stale or forged selection fails again at create. Per-image reasons (`ImageIssue`): `image_not_in_product`, `image_format` (only jpeg/png), `image_width_below`, `image_height_below` (each carries required and actual px), `image_aspect` (warning, `slice` will crop), `image_orientation` (warning when the image orientation differs from the area, rotation is not done), `image_dimensions_missing`. Product-level `PodStoreIssue` codes (blocker unless noted): `no_image` (product has no image), `image_not_selected`, `image_format` (only jpeg/png; media allows webp, Gelato docs accept jpg/jpeg/png/pdf), `image_too_small` (width/height below `ceil(mm/25.4*DPI)`, taking the larger orientation-matched pair; uses stored `media_versions.width/height`, no download), `image_aspect` (warning when ratio differs >2% from the area, `slice` will crop), `no_title`, `title_too_long` (>`GELATO_TITLE_MAX` `[confirm limit]`), `description_empty` (warning; blocker only if WP0 shows Gelato rejects an empty description), `description_too_long`, `template_unreadable`, `placeholder_missing` (template variant has no placeholder), `placeholder_multiple` (MVP supports exactly one per variant), `variant_unmapped`, `variant_not_external`, `paper_mismatch` (D1), `link_conflict` (ERP variant already linked to another uid), `already_created` (live row exists).

`paper_mismatch`: run existing `mapVariantOptions` on the ERP variant options; its `attributeFilters` (PaperFormat, PaperType) must all be satisfied by `getProduct(templateVariant.productUid).attributes`. Couché Fosco 250 g maps to `null` today (`POD_PAPER_MAPPING`), so those variants are blocked, which is exactly the D1 default. Attribute names to compare `[confirm via live read-only getProduct of the template uid]`. Do not infer size from the uid text (it says 8x12 inch).

Description: `descriptionToHtml(text)` splits on blank lines, escapes `& < > " '`, wraps each paragraph in `<p>`. Pure and tested.

### 4.4 Error taxonomy and messages (pt-BR in `src/lib/erp/catalog/gelato-store-view.ts`)

| Source | Code | Message (pt-BR) |
|---|---|---|
| env/store ID missing | `not_configured` | "A loja Gelato não está configurada no servidor." |
| 401/403 | `auth` | "A chave da Gelato não tem acesso à loja." |
| template 404 | `not_found` | "Template não encontrado na Gelato." |
| 400 (details sanitised, <=200 chars, URLs stripped) | `invalid_request` | "A Gelato recusou os dados: {detalhe}." |
| 429 | `rate_limited` | "A Gelato limitou os pedidos. Aguarde e tente de novo." |
| write timeout/network/5xx | `timeout`/`network`/`unavailable` | "Resultado desconhecido. Use 'Verificar na Gelato' antes de repetir." |
| bad shape | `unexpected_response` | "Resposta inesperada da Gelato." |
| `store_open_orders` | | "Há pedidos em produção para estas variações." |
| `store_uid_mismatch` | | "A Gelato devolveu um produto diferente do template. Nada foi vinculado." |
| `delete_not_applied` | | "A Gelato não removeu o produto. Tente de novo." |

## 5. UI (`src/components/erp/catalog/`, placed in `product-form.tsx` beside `ProductPodGroupLinkCard`)

All text from constants in `src/lib/erp/catalog/gelato-store-view.ts`; reuse `SectionCard`, `Button`, `InlineNote`, `NETWORK_ERROR_MESSAGE`, `QueryKey` (add `PodStoreProduct`), `can(auth, ...)`.

- `product-gelato-store-card.tsx`: SectionCard "Loja Gelato". No row: button "Criar na Gelato" (needs manage + link + view). With row: status panel (ERP state badge, raw `gelato_status`, last error, `links_synced`, badge "Precisa de atualização na Gelato" with reasons title/descrição/imagem, last observed and last webhook time), action buttons by state (Atualizar estado, Publicar, Enviar alterações, Desconectar, Excluir, Verificar na Gelato), each hidden or disabled without its permission.
- `gelato-store-create-dialog.tsx`: Template ID input with saved-template suggestions (select from `listGelatoTemplates`, A4 prefilled), "Ler template" calls `inspectGelatoTemplate`; shows template variant uid and placeholder name before confirm (US-1 AC3); per-ERP-variant select to template variant (auto when 1:1); has the image picker (`gelato-store-image-picker.tsx`); live checklist from `runStorePrecheck`; confirm disabled while blockers exist.
- `gelato-store-image-picker.tsx`: radio grid of the product's images (up to 10): thumbnail, `width x height px`, required px for the chosen template variant and DPI, a pass/fail/warn badge and the failure reason text (pt-BR constants, e.g. "Largura 1800 px; mínimo 2575 px a 300 DPI"). Failing images stay visible but are not selectable (disabled with the reason shown inline); the confirm button stays disabled until a passing image is selected; it reloads when the template or the template variant changes. Reused in the "Marquei a imagem na Gelato" dialog (which asks the owner to pick the ERP image now matching Gelato).
- `gelato-store-variant-checklist.tsx`: per variant rows: pre-check issues, store connection status, link status; plus readiness gaps via `evaluateVariantReadiness` (`readiness.ts`) and `podReadinessGapLabels`, linking to the existing `variant-pod-link-card.tsx` for verify, destinations, price, print file (manual).
- `gelato-store-confirm-dialog.tsx`: one reusable dialog for publish (no visibility switch; text "o produto será publicado na Gelato sem ficar visível na loja online"), update (shows overwrite warning), disconnect, delete (type-to-confirm name, open-orders list, reason field when overridden).
- Hook `useStoreProductView(id)` (TanStack Query `refetchInterval` on the DB view only, stop rule per 3.2); a button "Marquei a imagem na Gelato" shown only when the reason `image` is set; the card also shows the chosen artwork thumbnail. No readiness gap is added in MVP (`link_not_verified` already covers the draft links); `gelato_not_connected` stays a later `[approval]`.

## 6. Config

- `src/lib/erp/pod/store/templates.ts`: `GELATO_KNOWN_TEMPLATES: readonly { id: string; label: string }[]` with the A4 template `0e265d8a-e9a1-474f-8fa1-17a68a12803b`, label "A4 (200 g, sem couché)". IDs are not secrets. A table is justified only if the owner must edit templates inside the ERP (then a `has_action` write function, not now). Unknown IDs typed in the modal are allowed but must pass `getTemplate`.
- Mapping ERP variant -> template variant: explicit per-variant choice stored in `pod_store_variants`; auto-suggest only when the template has exactly one variant and one ERP external variant has `paper_mismatch` clear. Never persisted as a rule table (D2).
- Placeholder name and printable area: always from `getTemplate` at begin time (the owner has renamed the placeholder in the template, D3; still not assumed in code); stored in `pod_store_products.placeholder_name` for audit only; never a constant (the old sample name `38.sao-bento-station-1.png` appears nowhere in code).
- Env: `GELATO_STORE_ID` (server only, no `VITE_`), add the name constant `GELATO_STORE_ID_ENV` next to `GELATO_API_KEY_ENV`. `.env*` not read or edited by agents.
- Constants: `GELATO_STORE_VIEW_REFETCH_MS = 5000`, `GELATO_STORE_VIEW_REFETCH_DEADLINE_MS = 120000`, `GELATO_PUBLISH_VISIBLE = false`, `STORE_PRINT_DPI = 300`, `STORE_ASPECT_TOLERANCE = 0.02`, `GELATO_STORE_FILE_URL_SECONDS`.

## 7. Security

- Secrets: API key and store ID server-only; adapter files are `.server.ts`; no key, store ID in client bundles, logs, events or `last_error`.
- Untrusted input: `fileUrl` is built only from a DB `storage_key` and signed server-side; the browser never supplies URLs, Gelato IDs, title or description for writes. Our server never fetches a URL from a user; remote ids are regex-validated before use in paths (no SSRF/path injection). Gelato error messages are sanitised (strip URLs and signed query strings, truncate) before storing or showing.
- HTML: description is escaped plain text wrapped in `<p>`; no rich HTML leaves the ERP, so no stored XSS in Gelato's storefront. If rich text is added later, a server-side allowlist sanitiser is a prerequisite.
- Permissions: SQL is the authority (`has_action` in each function); server functions pre-check the same actions for clean errors. New actions are assigned to no role. Publish is separate from manage; override of open orders requires a reason and is logged.
- RLS read-only for `pod.view`; writes only via functions; append-only events; no delete.
- No card or customer data. Price is never sent or stored (D6).
- The signed image URL lives for 24 h and is not stored; `previewUrl` is never stored.
- Webhook: shared-secret header verified in constant time before parsing, body size cap, `storeId` must match `GELATO_STORE_ID`, payload never trusted for state (Get re-read), event stored before processing, no title/description/preview URL persisted from the payload. New RPCs are service-role only (revoke from `public, anon, authenticated`).
- Rate: one product per action; stop on 429.

## 8. Test plan (Vitest; no runner change; never claim live tests ran)

- Pure: `descriptionToHtml` (escaping, paragraphs, empty, 2000 chars); `requiredPx` (A4 218 x 308.29 => 2575 x 3642; orientation swap; rounding); `prechecks` (each issue code, warning vs blocker, CF 250 g blocked, webp blocked, multi placeholder, already created); `STORE_TRANSITIONS` (every pair, no backward); status map; correlation tag format; open-orders gate list; TS/SQL enum mirror (script).
- Mapping/schemas: template parse (full, missing placeholder, unknown fields kept); store product parse (unknown status => `unknown`); `buildCreateFromTemplateRequest` always `publishProduct:false`, `isVisibleInTheOnlineStore:false`, tag present; `buildUpdateBody` keeps every non-overlaid field and drops read-only keys (snapshot of a full product with `externalId`, `productVariantOptions`, tags); id regex rejection.
- Adapter (fake fetch, `gelato.test.ts` style): correct hosts/paths/header; create timeout => `unknown_outcome`, 400 => throws, 429 => rate_limited; update does Get then PUT and aborts if Get fails; delete: 200 + "Cant delete product." => `not_applied`; 200 then Get 404 => `deleted`; 200 then Get found => `pending`; list tag lookup found/none/inconclusive/multiple; writes never retried, reads retried 3x.
- Contract (`contract.test.ts`, both adapters): getTemplate, create (draft status `created`), lost response then `findStoreProductByTag` finds it, publish transitions, disconnect sets `not_connected`, delete then 404, same typed errors, same variant uids.
- Lifecycle (injected fakes): create happy path order of calls (begin before external call, record after); lost response => unknown; record failure after create => reconcile recovers; link failure => `links_synced=false`; uid mismatch stops linking; double click blocked by `store_in_flight`; stale version rejected; delete not applied keeps `deleting` and links stay draft.
- SQL (reviewed by reading plus `check:consistency`; no DB runner today): function permission matrix, state guard, open-orders gate, unique indexes, retire-on-delete, append-only events. Propose SQL test scenarios to `test-designer` before the migrations are applied.
- Webhook (`webhook.test.ts` style): wrong/missing secret => 401 and nothing stored; bad shape => 400; `storeId` mismatch => ignored; duplicate event id => 200 `already_handled`; event stored before processing; body status ignored and Get used; out-of-order and duplicate `updated`/`created` never regress state; `deleted` event with Get still found => no delete, with 404 => `deleted` and links `retired`; event before `record_create` => retried, then adopted by correlation tag; unknown product => ignored after cap; order events unaffected; 2xx within the inline timeout.
- Image picker (pure `evaluateImageCandidate` plus function tests): pass; each fail reason with required/actual px; webp fails; missing dimensions; aspect and orientation warnings; 10 images with a mix of pass and fail; changing the template variant or DPI re-evaluates; a failing image is rejected by `createGelatoStoreProduct` even if the browser forces its id; an `imageVersionId` of another product is rejected (`image_not_in_product`, also in SQL); the signed URL is built from exactly the chosen version's `storage_key` (assert key and that a different image's key is never signed); thumbnails are signed server-side with short expiry.
- D9 flag: title, description and image reasons each set and clear (update clears title/description; `ack_image` with a passing image clears image and rejects a failing one; removing the chosen image from the product sets `image`; changing the primary image does not; image never sent on update).
- UI: component logic tests only where pure (button visibility by state and permission, refetch stop rule, flag badge). Browser check by owner in draft mode.
- Manual/live (owner approves each): see section 10 gates.
- Validation per WP: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:consistency` (SQL or enums), `npm run db:types` after migration applied. No build.

Critical-zone review plan: every WP touching the provider writes, SQL, link writes or server functions goes through `code-reviewer` plus `ecommerce-integrations`; WP3/WP5 also `data-integrity-auditor` (state machine, locks, uniqueness, audit); WP2/WP3/WP5/WP8 also `security-analyst` (new host, key/store ID path, new actions, URL signing, error sanitising, webhook authenticity). WP8 also `ecommerce-integrations` and `data-integrity-auditor` as the Gelato webhook zone. `financial-auditor` only if D6 (price) changes.

## 9. Work packages (small, ordered, each independently verifiable)

| WP | Scope | Main files | Depends | Owner decision first? | Can start now |
|---|---|---|---|---|---|
| WP0 | Read-only live confirmation (no code): see section 10 | notes in the PR for WP1 | env `GELATO_STORE_ID` | no | yes |
| WP1 | Provider read side: types, endpoints, schemas, mapping, `getTemplate`, `getStoreProduct`, `findStoreProductByTag`, `NotConfigured`, `GelatoConfig.storeId`, fake read side, contract + adapter tests | `shared/pod/{types,provider,errors}.ts`, `gelato/{endpoints,schemas,mapping,unconfirmed}.ts`, `fake/index.ts`, tests, `provider-factory.server.ts` (`podStoreProviderFor`) | WP0 for shapes (tolerant parsing lets it start) | no | yes |
| WP2 | Provider write side: create, update (Get-merge-PUT), publish, disconnect, delete + fake + contract tests | same files | WP1; WP0 items 3-6 | no (live write test needs owner approval) | after WP1 |
| WP3 | Schema `[SCHEMA]`: 4 migrations, TS constants (`store/types.ts` enums), `Action.Pod.*`, `errors.ts` messages, `check-consistency.mjs` columns, `roles-and-actions.md` | `supabase/migrations/20270208*`, `actions.ts`, `errors.ts`, `scripts/check-consistency.mjs` | none | yes: schema + permission names approved | after approval |
| WP4 | Pure domain: `description.ts`, `prechecks.ts`, `transitions.ts`, `templates.ts`, `needs-update.ts` (D9 flag), `image-candidate.ts` (`evaluateImageCandidate`), constants, tests; `POD_PAPER_MAPPING` entries once the owner supplies the paper names | `src/lib/erp/pod/store/*`, `option-mapping.ts` | WP1 types | DPI/bleed (constant); paper names from owner (D1 data change) | yes (mapping entries later) |
| WP5a | Server read/precheck: `listGelatoTemplates`, `inspectGelatoTemplate`, `listStoreImageCandidates`, `runStorePrecheck`, `getStoreProductView` | `store.functions.ts`, `schemas.ts`, `print-url.server.ts` (`seconds`) | WP1, WP3, WP4 | none (D7 decided: warn) | after deps |
| WP5b | Server create + reconcile + refresh + link | `lifecycle.ts`, `store.functions.ts` | WP2, WP3, WP4, WP5a | file fetch semantics (WP0 #4) | after deps |
| WP5c | Server publish (always not visible) + update + `ackStoreImage` | same | WP5b | none (D8, D9 decided) | after WP5b |
| WP5d | Server disconnect + delete + open-orders override | same | WP5b | none (D4, D5 decided) | after WP5b |
| WP6a | UI: card, create dialog with image picker (`gelato-store-image-picker.tsx`), status panel, DB-view refetch | `src/components/erp/catalog/*`, `gelato-store-view.ts`, `QueryKey` | WP5a, WP5b | no | after deps |
| WP6b | UI: publish and update dialogs, variant checklist, needs-update badge and image ack | same | WP5c | no | after deps |
| WP6c | UI: disconnect and delete dialogs | same | WP5d | no | after deps |
| WP8 | Webhook (D10): extend `normalize.ts`/`ingest.ts` for `store_product_*`, `pod_store_event_process` + `pod_store_webhook_apply` migration (`20270208000500_pod_store_webhook.sql`), `ServiceRpc` entries, server-side Get-confirm step, retry/adopt logic, tests | `src/lib/erp/pod/webhook/*`, `service.server.ts`, `src/routes/api/webhooks/gelato.ts` (no route change expected), new migration | WP1 (Get), WP3 (tables, `record_remote`); WP0 webhook items | yes: owner registers the store-event webhook and secret in the Gelato portal (test) | after deps; the app is correct without it (refresh fallback), so ship WP5b without waiting |
| WP7 | Docs: update `gelato-integration.md`, `roles-and-actions.md`, product doc status; final review round | `docs/*` | all | no | last |

Per-WP acceptance (short): WP1/WP2 contract tests green for both adapters, no unknown-field loss in `buildUpdateBody`, create never sends `publishProduct:true`. WP3 `check:consistency` clean, SQL functions refuse without the action, state guard rejects every pair outside section 3.1. WP4 coverage of every issue code. WP5 each function denied without permission, no write before pre-check pass, begin-before-call ordering proven by tests. WP6 no action visible without permission, refetch stops, all strings constants. WP8 every webhook test in section 8 green, `check:consistency` clean for the new `ServiceRpc` entries, no state ever read from the webhook body. Each WP lists typecheck, lint, format:check, plus consistency/db:types when SQL or enums change.

Parallelism: WP1, WP4 and (after approval) WP3 are independent and can run together; WP8 follows WP3. Nothing in WP5 or later starts before WP3 is applied to a dev database (`db:types`).

## 10. Live read-only confirmations before coding (test key, GET only)

| Before | Confirm |
|---|---|
| WP1 | Webhook portal facts (read-only, nothing created): can the webhook URL receive store events, are events subscribed per type, can a custom secret header be set for them, any signature mechanism in the portal, `livemode` on store events. Get template shape (known); same API key works on the ecommerce host; list products shape, query paging, whether `tags` and `externalId` come back; Get product on an existing product if any (variants, `connectionStatus`, `productVariantOptions`); error body format and 404 body; rate-limit headers. Template variant uid `getProduct` attributes names (PaperFormat, PaperType) for the D1 check |
| WP2 | Does create-from-template accept `externalId` (if yes, prefer it over tags); are `tags` accepted and returned on create; empty description accepted; title max length; does PUT leave variants untouched; delete queue delay. Needs one owner-approved draft create + delete on the real store (state the exact call first) |
| WP3 | None (SQL). Owner approves schema, action names, defaults of D4/D5 |
| WP4 | DPI and bleed rule (owner); title/description limits (from WP0) |
| WP5b | Does Gelato copy `fileUrl` at create or fetch lazily (draft create, then compare `previewUrl` after the URL expires); size limits and accepted formats for `fileUrl`; response of create includes variants with `productUid` and `connectionStatus` at once (else record_create needs a follow-up Get, adapter does it) |
| WP5c | Publish with no external platform becomes `active` at once; effect of `isVisibleInTheOnlineStore = false` (product stays hidden from the Gelato online store but connected, variants usable); whether publish needs a store price; whether the PUT leaves images untouched |
| WP8 | In test, with the owner-approved draft create, publish and delete: which events fire (`spc_`, `spu_` once or per status step, `spd_`), real payload (full product vs ids, `storeId`, `status`, tags present), delivery order and delay, retry behaviour (3 x 5 s), event `id` stability on retry, header/secret delivery, whether our own API calls echo events |
| WP5d | Disconnect effect on orders placed by `productUid`; whether reconnect exists; delete of a published product |

## 11. Blockers and risks

- Owner: schema and permission names (WP3); DPI/bleed; the ERP paper data change per D1 plus the paper names for `POD_PAPER_MAPPING`; registering the store-event webhook and secret in the Gelato portal (WP8). D1-D10 otherwise decided.
- Webhook authenticity gap: the Gelato doc defines no signature or secret for events. The existing design relies on a custom shared-secret header configured in the portal `[confirm possible for store events]`. If it is not possible, WP8 does not ship; refresh/reconcile remain the status source, and the owner must accept or reject an unauthenticated alternative (not recommended).
- Webhook events can be lost after 3 tries and arrive out of order: that is why the processor re-reads Get and why refresh/reconcile stay.
- Unverified and risky: tag-based reconcile (tags may not be returned on list), lazy file fetch vs 24 h URL, ecommerce host key, `externalId` on create.
- Not in this design: reverse sync or import of unmanaged Gelato products, image update in Gelato (flag only), price sync, template webhooks (`store_product_template_*`), bulk create, reconnect.
