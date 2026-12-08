# Gelato store sync: code review

Scope: uncommitted tree plus HEAD commit 3513c37 (provider, store*.ts, migrations 20270208000100..500, webhook changes, card/dialogs). Static read only; nothing executed, no DB, no external calls. Critical zone: Envio a Gelato (the productUid written to the link prints).

## Verdict

Changes requested. No proven blocker. Two majors (M1, M2) can mis-state or dead-end the lifecycle on the real store and must be resolved or confirmed against Gelato before any live draft/publish. The core safety design is sound: productUid comes only from the template read and the Gelato response, with a DB hard stop on mismatch; begin-before-call; unique index blocks a duplicate create after unknown outcome; writes are never retried; links go to draft before disconnect/delete calls; every server function has a permission guard and SQL re-checks `has_action`; delete is only final after a 404.

## Major

**M1. No `draft -> active` transition (publish on a store with no external platform).**
`20270208000200_pod_store_tables.sql:83-94` (`pod_store_transition_ok`) and `store-transitions.ts:STORE_TRANSITIONS` allow `draft>publishing` only. `begin_action(publish)` leaves state `draft` (`20270208000400:64`), so a publish response of `active` (design says this is expected for a store without a platform, `[confirm]`) hits the else branch in `remote_apply` and is stored as `remote_drift` while Gelato is live. Consequences: ERP says draft for a live product, op lease not cleared (`v_clear` needs publishing/active/publish_failed), delete skips the "active needs reason" rule (`20270208000400:42`).
Fix: allow `draft>active` and `publish_failed>active` (SQL, TS table, tests), or move to `publishing` in `begin_action(publish)`.

**M2. A never-published draft can be classified `disconnected` (dead end), and TS/SQL disagree.**
`20270208000400:144-150` and `20270208000500:183-189` set `disconnected` when all variants are `not_connected` for states draft, publish_failed and active. A fresh draft with no platform may well report `not_connected` (docs only say disconnect causes it). First refresh or the `store_product_created` echo would then push the row to `disconnected`, whose only exit is delete; publish becomes impossible. The pure mirror `applyObservation` (`store-transitions.ts`, `current === Active` only) differs from SQL, so the unit tests do not describe the real behaviour.
Fix: only derive `disconnected` from `active`/`publish_failed`, or only when the op is `disconnect` or the previous observation was `connected`; align the TS mirror and add the test. Confirm real draft connectionStatus first (WP0).

**M3. PUT-replace data loss is not gated.**
`gelato-provider.server.ts` `updateStoreProduct` sends `buildUpdateBody` (`mapping.ts`) which deletes `variants` (READ_ONLY_PRODUCT_KEYS) before PUT. Whether PUT keeps variants is unconfirmed (`GelatoUnconfirmed.StoreUpdateKeepsVariants = false`), yet that flag, `StoreEcommerceHostSharesApiKey` and `StoreEmptyDescriptionAccepted` are never read (`grep` shows no consumer), so writes are live against unverified contracts. After the PUT nothing checks that variants/productUids survived: `remote_apply` only flags a uid mismatch for variants it still sees; vanished variants pass silently. Also the body is spread from the zod passthrough object; any `tolerant()` field that failed parsing would be dropped from the PUT.
Fix: refuse update (NotConfigured-style) until the flag is true, or build the body from the raw response; after PUT compare the response variant count/uids with `pod_store_variants` and mark mismatch.

## Minor

- m1. Shared link across two live store products. `begin_create` (`20270208000300:81-86`) accepts a variant already linked with the same uid; unique index is only `(product_id, template_id)`. Two templates with the same uid then share one link; deleting/disconnecting one retires/drafts the link the other still needs (`pod_store_finish_delete`, `begin_action`). Fix: reject a variant that belongs to another non-deleted `pod_store_variants` row.
- m2. `findStoreProductByTag` (`gelato-provider.server.ts`, list loop) skips list items that fail the schema. Today `StoreListTagFilter=false` makes it `inconclusive`, but once flipped a malformed match would yield `none_confirmed` and a duplicate create. Fix: any unparsable item => inconclusive.
- m3. `runStoreReconcile` (`store-lifecycle.ts:605-623`) marks `create_failed` on any lookup result when a reason is given, including `inconclusive`. Acceptable by design (owner attests absence) but the UI must say so; no code guard.
- m4. `create_unknown` rows that already hold a `gelato_product_id` (uid mismatch path, `20270208000300:165-174`; webhook `:412-418`) cannot be deleted from the ERP (begin_action state list), cannot be refreshed (`remote_apply` raises `store_state_invalid`), and a webhook `not_found` for them fails on the guard trigger (`create_unknown>deleting`) and retries forever. The orphan Gelato draft needs manual cleanup. Fix: allow delete from that case or a manual-resolve path.
- m5. `pod_store_record_remote` / `record_create` / `begin_create` are granted to `authenticated` and trust client-supplied status, variants and `expectedProductUid`. A holder of `pod.store_manage`(+`pod.link`) can bypass the server functions via direct RPC. Not a new escalation (`pod_link_variant` already accepts any uid for `pod.link`), but the "Gelato response is the source" guarantee is only enforced in TS. Document, or restrict the observation RPCs to server-held calls.
- m6. Links can be re-verified while the store product is `deleting`, `disconnected` or after a failed delete/disconnect (links stay draft, `pod_set_link_status` has no store guard). The design lists this as a follow-up; until done the fail-closed draft state is manual-only.
- m7. After recover-by-tag (`store-lifecycle.ts:561`, and webhook adopt `store-observe.ts`) the description hash is taken from Gelato's returned HTML, not from `descriptionToHtml(erp)`, so the "needs update: description" badge can stay on permanently if Gelato normalises HTML.
- m8. `gelato_status` is overwritten with the literal `unknown` for unmapped remote statuses (`store-lifecycle.ts` passes `product.status`), losing the raw value the design says to keep.
- m9. `isOpenOrdersMessage` compares the translated message string (`gelato-store-view.ts:254`); a message edit silently disables the override prompt. The dialog also shows a generic note, not the list of open orders (US-7 AC1). `pod_store_open_orders` state list was not cross-checked against the `pod_orders` state enum.
- m10. UI shows a create button only when no live row exists (`product-gelato-store-card.tsx:194`), so the "several templates per product" the schema allows is unreachable.
- m11. `store-provider.server.ts` reads `GELATO_STORE_ID` via `process.env` while `podStoreProviderFor` uses `readEnv`; on Workers these can diverge. Use one reader.
- m12. Delete of an `active` product without a reason returns generic `setting_invalid` from SQL if the client check is bypassed; fine via UI.

## Checked and OK

- Permission matrix: every server function guards via `STORE_PERMISSIONS`; SQL repeats `has_action` first (publish: `pod.store_publish`; create/disconnect/delete/link: manage+link).
- Idempotency: tag fixed in DB before the Gelato call; `unknown_outcome` on timeout/5xx/429/unreadable 2xx; definite 400/401/403 only thrown; unique live index blocks second create.
- Open-orders gate runs before links are drafted and rolls back with the exception; override logged as event.
- Update: Get, uid check, optimistic version lock in `begin_action`, then PUT.
- Delete: 200 with failure body => `not_applied`; final state only after 404 (`finish_delete`), links retired.
- Redefinitions of `pod_event_process`, `pod_event_confirm_target`, `pod_event_payload_sanitize` match the previous bodies apart from the store branches. Webhook body is only a trigger; state comes from a server Get.
- No code comments found (one `eslint-disable` line in `store-db-untyped.ts:42`); pt-BR text is in constants; no money values introduced.

## Not reviewed

Fake provider and contract tests, `gelato-store.test.ts`, `store-lifecycle.test.ts`, create dialog, image picker, status panel, variant checklist, ack dialog, `store-view-types`, `check-consistency` run, typecheck/lint (not executed), RLS behaviour in a real DB (no SQL runner), `docs/` text accuracy.

## Required before live use

1. Fix M1 and M2 (or confirm with a read-only GET what a fresh draft reports) and add SQL-level tests for the transition table.
2. Gate or verify M3 before the first update; enforce the unconfirmed flags in code.
3. Owner-approved draft create/delete on the test store to confirm create response shape, tags on list, file URL fetch semantics.
