# Gelato store sync: integration review

Scope: uncommitted working tree against `docs/gelato/*` (read 2026-12-07; docs are a local copy of the official pages, not re-fetched). Static review only: no code run, no external call, no `.env` read.

**Verdict: ship with fixes.** Read-only live checks may start now. Do not run any live write (create/publish/update) until B1, M1, M2 and M3 are fixed or consciously accepted. No finding can change what is sent to production (see section 6).

## 1. Contract check (code vs docs)

| Item | Code | Docs | Result |
|---|---|---|---|
| Base URL, `X-API-KEY` | `endpoints.ts:25`, `exchange()` | ecommerce-api.md "Geral" | match. Same key on this host: `[confirm]` |
| Get template | `GET /templates/{id}` | #1 | match; fields `variants[].id/productUid/imagePlaceholders[].name/width/height` match |
| Create from template | `POST /stores/{s}/products:create-from-template` | #3 | path, method match. Body: `templateId,title,description,tags,publishProduct:false,isVisibleInTheOnlineStore:false,salesChannels:["web"],variants[].templateVariantId/imagePlaceholders[].name/fileUrl` all documented. `fitMethod` omitted (default `slice`). `publishProduct:false` is hard-coded in `buildCreateFromTemplateRequest`, not an input: OK |
| Get product | `GET .../products/{id}` | #4 | match |
| List | `GET .../products?order&orderBy&offset&limit` | #5 shows a GET with a JSON body | query string is `[confirm]`; fail-safe (dedup by id, truncation => inconclusive) |
| Update | `PUT` Get-merge-PUT | #6 | method/path match; see M2 |
| Publish | `POST ...:publish` body `{isVisibleInTheOnlineStore:false}` | #8 | match; `scopes` omitted = all, see m5 |
| Disconnect | `POST ...:disconnect`, no body | #9 | match |
| Delete | `DELETE`, body check `"Cant delete product."`, then Get; only 404 counts | #10 notes | match, including "200 is not success" |
| Status values | `created, publishing_queued, publishing, publishing_error, review_failed, active`, unknown => `unknown` | #4/#8 | match |
| Connection values | `created?, connected, not_connected, ignored` | #4 lists 3 (no `created`) | tolerant, OK |
| Image formats | only jpeg/png accepted (`STORE_ALLOWED_MIMES`) | jpg, jpeg, png, pdf | stricter than docs: OK. SQL repeats it (`mime in ('image/jpeg','image/png')`) |
| Placeholder name | read live from Get template, per template variant (`firstPlaceholder`), stored for audit | guide: name must equal the template's | OK, no constant |
| Webhook events | `store_product_created/updated/deleted`, ids `storeProductId`, `storeId` | webhooks.md #5-7 | match. Deleted event carries only `id,event,storeProductId` (no `storeId`): see M5 |

Tags: 1 correlation tag `mp-<12 hex>`; limits (13 tags, 255 chars) respected.

## 2. Blocker

**B1. Publish on a store without an external platform cannot reach `active`.** Docs (#8, guide 2): such a store becomes `active` immediately. The ERP transition table has no `draft>active` (nor `publish_failed>active`, `disconnected>active`): `20270208000200` `pod_store_transition_ok`, `store-transitions.ts` `STORE_TRANSITIONS`. `pod_store_remote_apply` then sets `last_error_code='remote_drift'`, state stays `draft`, and `op` is not cleared (`v_clear` needs `v_to in (publishing, active, publish_failed)`), so the 2-minute lease just expires; every later refresh/webhook repeats the drift. The fake provider and the contract fixture always answer `publishing`, so no test sees it (`fake/index.ts` `publishStoreProduct`, `contract.test.ts` publish route). Fix: allow `draft>active` and `publish_failed>active` in SQL and TS (same new migration; never edit the existing one), add a fake scenario `publish returns active`, test the pair. Whether the target store has an external platform is `[confirm]` (read-only: Get store/products).

## 3. Major

**M1. Create response may not contain variants, and nothing recovers.** Docs #3 response table lists no `variants`. `runStoreCreate` matches remote variants from `result.product.variants` only; no follow-up Get (the architecture doc 10/WP5b promised one). If absent, `gelato_variant_id`/`product_uid` stay null, `pod_store_link_variants` raises `store_uid_mismatch` (create.sql:248-250), `links_synced` stays false, publish is blocked forever, and refresh cannot fill the ids (`record_remote` matches by `gelato_variant_id`). Fail-closed, but the feature is dead. Fix: in `runStoreCreate` (and reconcile) call `getStoreProduct` when `product.variants` is empty or short, before `recordCreate`; let `record_remote`/a new step fill ids for a draft row with null ids.

**M2. Get-merge-PUT cannot preserve what Get does not return.** Docs #4 Get response lists no `tags`, `productType`, `vendor`, `collectionsIds`, `templateName`, `personalizationSettings`, `productVariantAttributes`, `metadata`; docs #6 says PUT clears exactly these. `buildUpdateBody` (`mapping.ts:436`) spreads whatever Get returned, so any field Get omits is wiped (correlation tag is re-added from the ERP row, which is good; `externalId` and `productVariantOptions` are returned, so kept). Also null values (`externalId: null`, `description: null`) are echoed back and may be rejected. Whether PUT leaves variants/images alone is `[confirm]` (`StoreUpdateKeepsVariants` is declared but never read). Fix before any live update: after Get, abort unless the fields the PUT will omit are known; after PUT, Get again and compare (variants count, `externalId`, `productVariantOptions`, tags); drop null keys. Live test 11 decides.

**M3. Empty description.** Docs #3: `description` is required. Code sends `""` (`descriptionToHtml(null)` returns `""`); the planned `<p></p>` fallback is not implemented and `GelatoUnconfirmed.StoreEmptyDescriptionAccepted` is unused. A 400 is a definite failure (row `create_failed`, no orphan), so it is safe but a product without description cannot be created. Fix: send `<p></p>` when empty, or make `description_empty` a blocker; confirm with live test 9.

**M4. Out-of-band delete/disconnect: inconsistent and irreversible effects.**
- Webhook `deleted` path retires links when Get answers 404 (`webhook_apply`, lines 308-330). The row is matched by `gelato_product_id` only (`v_store is null or ...`) and the Get uses the env store id. The deleted event has no `storeId` (docs #7), so the store check is skipped. Docs #6 note that a missing store also gives 404. If `GELATO_STORE_ID` changed or is wrong in the webhook runtime, a live product is treated as deleted and links go to `retired`, which has no way back (`pod_links.sql:242-243`: `retired` is never a source). Fix: in `observeStoreEvent` and `webhook_apply`, require the row's `store_id` equal to the store id the Get used, else `ignored store_mismatch`; optionally keep the 404 body message in `PodError` to distinguish product vs store not found.
- Refresh path (`pod_store_record_remote`) observing all variants `not_connected` moves state to `disconnected` but leaves verified links untouched, while the webhook path sets them to `draft`. Same fact, two outcomes. Decide the rule (see Q1) and put it in `pod_store_remote_apply` once.

**M5. Contract tests share the code's assumptions.** `gelato-store.test.ts`, `contract.test.ts` fixtures and the fake encode: list returns tags, publish returns `publishing`, create returns variants, Get returns every field. None of the four is confirmed, so green tests prove nothing about Gelato (B1, M1, M2 are invisible). State this in the PR; the live tests below replace the assumptions with recorded fixtures.

## 4. Minor

- **m1. Signed file URL (24 h, `GELATO_STORE_FILE_URL_SECONDS`).** Docs say variants and mockups are built "in the background" (guide 1) but not when `fileUrl` is fetched or whether it is copied. If Gelato refetches lazily (re-render, order by `storeProductVariantId`), the image breaks after 24 h. Impact here is limited because ERP orders send their own `files` by `productUid` (section 6); the store artwork only drives mockups/preview. Test 9 settles it. Do not extend to a permanent public URL without owner approval.
- **m2. Create timeout/429/404 all become `unknown_outcome`** (10 s default timeout, `CREATE_DEFINITE_FAILURES` = 400/401/403 only). Safe, but a 429 or a template/store 404 (definitely not created) forces a manual "confirm absence" with reason. Consider treating 429 and 404 as definite. Create-from-template may be slower than 10 s: measure in test 9.
- **m3. Reconcile with `reason` marks `create_failed` even when the lookup was only inconclusive** (`runStoreReconcile`). `StoreListTagFilter` is false, so the lookup is always inconclusive when nothing matches; the owner's reason is the only guard. A product that does exist becomes an orphan in Gelato (no duplicate sale, but invisible to the ERP; the webhook adopt path only handles `creating/create_unknown` rows). Keep the UI text that tells the owner to check the dashboard first.
- **m4. Adopt/recover stores the hash of the remote HTML** (`recoverFoundProduct`, `buildFoundObservation`). If Gelato normalises HTML the "needs update" flag stays on. Compare after normalisation or store the ERP hash.
- **m5. Publish sends only `isVisibleInTheOnlineStore:false`.** Omitted `scopes` means all (`product, variants, shipping_profiles, prices, images, videos`). With D6 (no price sync) the effect of publishing `prices`/`shipping_profiles` from the template is unknown. Test 12; consider explicit `scopes`.
- **m6. Unused `[confirm]` flags.** `StoreEcommerceHostSharesApiKey, StoreCreateAcceptsExternalId, StoreEmptyDescriptionAccepted, StoreUpdateKeepsVariants, StoreListQueryStringPaging` are declared in `unconfirmed.ts` but only `StoreListTagFilter` gates behaviour. Either wire them or delete them so they do not look like protection.
- **m7. `STORE_TITLE_MAX = 140` and `STORE_DESCRIPTION_MAX = 2000` are invented limits** (docs give none). Keep as ERP limits, label them as such.
- **m8. Open-order gate counts `submitting..cancel_requested` only.** `pending` orders (paid, not yet sent) are not counted; disconnect/delete moves their links to `draft`/`retired`, and the send gate then refuses them (`pod_send_gate`: link must be `verified`). Fail-closed and payload-neutral, but the owner sees stuck sends. Warn in the dialog or include `pending`.
- **m9. Delete adapter** treats any 404 after a failed DELETE as deleted (same store-vs-product ambiguity as M4); acceptable in-app because `loadOwnedRow` rejects a row whose `store_id` differs from the env store.
- **m10. Template webhooks** (`store_product_template_*`) share the `store_product_` prefix, so `pod_event_process` routes them to `pod_store_event_process`, which ignores them (`unknown_type`). Correct, but add a test.

## 5. Checks that passed

- Create is always draft and hidden; `publishProduct` is not an input. Publish is a separate permission and always `visible:false`.
- Correlation tag is stored in the DB before the external write (`begin_create`), resent on PUT (`runStoreUpdate` and `buildUpdateBody`), lookup requires exhaustive paging before `none_confirmed`; duplicates raise `multiple_products`.
- Writes are never retried (`request`); reads retry 3x within 15 s.
- Delete counted only after 404 (adapter and `runStoreDelete`), `pending` and `not_applied` keep `deleting`; links go to `retired` only in `finish_delete` or on a verified 404.
- Webhook: shared-secret header, constant-time compare, size cap, event stored with unique id before processing, body never used for state (Get re-read, `store_observation`), observations older than `last_observed_at` ignored, state never regresses (except the gaps in B1), echo events harmless, unknown/foreign products never created or imported, new RPC not granted to `authenticated`. Authenticity itself is unverified (Q3).
- Permissions: new actions are SQL-guarded in every function; path ids regex-checked and URL-encoded.

## 6. Interplay with the order path

Order requests (`buildOrderRequest`) send `productUid` plus `files[]`; `storeProductVariantId`, `designId` and `templateId` are never sent (grep over `src`). Store sync touches production only indirectly: (a) `pod_link_variant` writes `product_uid` from the Gelato response, guarded by `begin_create` (an existing non-retired link must have the same uid) and by `price_active_exists`; (b) disconnect/delete/out-of-band events move links to `draft`/`retired`, which makes the send gate refuse (fail-closed). `print-url.server.ts` change keeps the default lifetime for the order path. The documented effect of Gelato disconnect ("orders of those variants do not enter production", #9) concerns orders referencing the store variant, so orders by `productUid` should be unaffected `[confirm]`. Nothing here can alter an order payload.

## 7. Open `[confirm]` items and live test order

Read-only first (GET only, test key; nothing created):

1. Same API key accepted on `ecommerce.gelatoapis.com` (`GET /templates/{id}`).
2. Template `0e265d8a-...`: variants, `productUid`, placeholder count/name (renamed by owner), area mm (expect 218 x 308.29), `variantOptions`.
3. Product-host `getProduct(template productUid)`: attribute names/values for the paper check (`PaperFormat`, `PaperType`).
4. Store identity: does the store have an external platform (decides B1); response of `GET .../products` for the store: `products` key, query-string `offset/limit` honoured or ignored, `limit` cap, whether `tags` and `externalId` are returned.
5. `GET` of a random product id on the right store, and of any id on a wrong store id: status, body `code/message` (can they be told apart? decides M4).
6. If a product exists: full Get body. Which of `tags, productType, vendor, collectionsIds, templateName, personalizationSettings, productVariantAttributes, metadata` are present; `externalId`/`description` null or absent; variant fields incl. `productUid`, `connectionStatus` (decides M2).
7. Portal facts (no event fired): can store-event webhooks use the same URL, be subscribed per type, send a custom header (our `x-gelato-webhook-secret`), include `livemode`; any signature mechanism.
8. Rate-limit headers and error body shape (`code,message,requestId,details`).

Draft writes (needs explicit owner approval of the exact calls; one test product; clean up at the end):

9. Create from template, 1 variant, `publishProduct:false`, short-lived signed URL (e.g. 2 min): response shape (variants? `tags` echoed? `description` required? try `""` then `<p></p>`), `externalId` acceptance, title length, latency vs 10 s, whether the artwork is fetched at create (compare `previewUrl` after URL expiry), jpg vs png, default `fitMethod`.
10. Immediate Get: status `created`, variants `productUid`/`connectionStatus`, `publishingErrorCode`.
11. Get-merge-PUT: diff of the whole Get before/after (tags, vendor, productType, externalId, productVariantOptions, variants, images); also a PUT with a null `externalId`.
12. Publish `isVisibleInTheOnlineStore:false`: status sequence (direct `active`?), effect on prices/shipping profiles, repeated publish idempotence.
13. Webhooks for steps 9-12 and 14-15: which events fire (`spc_`, `spu_` once or per status), real payload, `id` stability on retry, delay, order, header delivery, echo of our own calls.
14. Disconnect: variants `not_connected`, status afterwards, reconnect option; then create an order with `orderType: "draft"` (not charged, not produced) by `productUid` for a disconnected variant to confirm it is accepted.
15. Delete: DELETE body, queue delay, Get after (still present?), 404 body, second DELETE, `store_product_deleted` payload (has `storeId`?).

Fixtures recorded from 4, 6, 9, 11, 12, 15 should replace the invented ones in `gelato-store.test.ts` and `contract.test.ts`.

## 8. Questions for the owner

- Q1. When a product is disconnected or deleted in Gelato (including from the Gelato dashboard), should the ERP stop selling the variant? Fulfilment is by `productUid`, so Gelato store state does not stop production; today the webhook path stops sales and the refresh path does not.
- Q2. Should `pending` (paid, unsent) orders block disconnect/delete (m8)?
- Q3. If the portal cannot send the secret header for store events, is refresh-only acceptable? An unauthenticated endpoint is not recommended (the re-read design limits damage to extra Get calls and event-table noise).
- Q4. Publish scopes (m5) and DPI/bleed (constant 300) remain owner decisions.

## 9. Not reviewed or only skimmed

UI components and hooks; `store-precheck.ts`, `store-rpc.ts`, `store-context.ts` (only the image/storage-key query); `gelato-store-view.ts`; fake provider internals; `mapping.test.ts`, `store-lifecycle.test.ts`, `store-webhook.test.ts` (names only); migrations `...000200` and `...000300` read partially (transition/status functions, `begin_create`, `link_variants`, `mark_create_failed`); `pod_link_variant` and `pod_set_link_status` internals; `gelato-orders-api.md` read only for `storeProductVariantId`/`productUid`. No SQL was executed; no tests were run.
