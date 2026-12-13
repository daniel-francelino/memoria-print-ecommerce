# Gelato store sync: data integrity review

Date: 2026-12-08. Scope: uncommitted `supabase/migrations/20270208000100..500`, against `20261106000100_pod_links`, `20261108000300_pricing_gates`, `20270206000100`, `20270113000100_pod_orders`, `20270124000100_pod_events`, `20270202002400_pod_webhook_confirm`. Also the TS mirrors (`src/lib/erp/pod/store/types.ts`, `scripts/check-consistency.mjs`) and the callers in `store-lifecycle.ts` and `webhook/store-observe.ts`, where they explain how the SQL is called. Method: static reading only. The SQL has never run anywhere. `npm run check:consistency` was run and passed, but it did not compare the CHECK lists because no local DB is running.

## Verdict

**Approve with changes.** No blocker found: reading the SQL, I found no syntax or plpgsql errors, and every write is transactional, version-checked and logged. Fix the majors M1-M5 before the migrations are applied to any database. M1 and M2 make core flows unusable or stuck. M3-M5 can leave ERP state contradicting Gelato.

## Verified correct

- Redefinitions: in `pod_event_process` (500:472-531), the only change from 20270124000100:388-444 is the dispatch at 500:498-501. The order branch of `pod_event_confirm_target` (500:83-97) is identical to 2400:97-111. `pod_event_payload_sanitize` (500:30-51) is the original plus two whitelisted id keys. `create or replace` keeps the existing grants.
- `pod_events_guard` (20270124:86-111) does not freeze `store_observation`/`store_observed_at`, so `pod_store_event_observe` can write them, and payload and identity stay immutable.
- Uniqueness: one live row per (product, template) (200:37-38). The Gelato id is unique per store (200:35-36). The correlation tag is unique (200:11). The template variant and Gelato variant are unique (200:57-62). A double create is caught by the partial index and mapped to `store_duplicate` (300:90-92).
- Lease/optimistic lock: every authenticated write goes through `pod_store_lock` (`for update` + version). `begin_action` refuses an op whose lease is still active (400:28-30). The webhook path locks the row (500:293-295, 358).
- Event dedupe comes from the existing `pod_events (provider, event_id)` unique constraint plus `processed/ignored` replay (500:487-489). The body is never trusted: state comes only from the server-side Get observation.
- RLS: select only, for `pod.view`. Tables are revoked from `service_role`. Writes go only through SECURITY DEFINER functions with `set search_path` and `has_action` first. The internal webhook functions are revoked from every role (500:533-538).
- The TS enums match the SQL CHECK lists (`types.ts`, `check-consistency.mjs:211-215`). Referenced columns exist (`pod_order_items.order_id/order_item_id`, `order_items.variant_id`, `product_images.version_id`, `media_versions.mime`). The `pod_orders` states in the open-orders gate are valid.

## Findings

### Major

- **M1. Publish cannot reach `active` or `publish_failed` directly.** The transition table `200:85-93` has no `draft>active`, `draft>publish_failed` or `publish_failed>active`. `begin_action(publish)` keeps the state unchanged (`400:64`). If the publish response, or a later observation, is `active`, or `publishing_error` (the doc expects an immediate `publishing_error` for a blocked store, and an immediate `active` is `[confirm]`), then `pod_store_remote_apply` records `remote_drift` and the row stays `draft` permanently (`500:194-201`). `op=publish` is not cleared either (`500:203-206`, because `v_to` is still `draft`). Fix: add those pairs (with TS `STORE_TRANSITIONS`), or have `begin_action(publish)` move to `publishing`.
- **M2. Disconnect/delete always fail for a variant with an active market price.** `begin_action` drafts verified links through `pod_set_link_status` (`400:54-61`). That function raises `price_active_exists` for any non-verified target (`20261108000300:299-301`). `finish_delete` has the same problem (`400:287-294`). Sellable variants normally have an active price, so the D5 open-orders override is never reachable. It rolls back cleanly, so no data is corrupted, but the flow is unusable. Decide whether to deactivate or suspend the price in the same transaction, or document "deactivate price first" and add a pre-check.
- **M3. Webhook echo can make the action's own `record_*` call fail.** Every observation bumps `version` (`500:220`, `500:311-327`). After a publish, update or disconnect the server calls `record_update`/`record_remote` with the version returned by `begin_action` (`store-lifecycle.ts:743-757`, `789-796`). If the echo webhook is processed first (inline confirm path), those calls fail with `version_conflict`. `pushed_title`/`pushed_description_hash` are then never written, so the D9 flag stays on after a successful push, and `op=update` stays until the lease expires (it is cleared only for `source='action'`, `500:206`). Fix: let `record_update` and `source='action'` validate op ownership instead of the exact version, or stop observation-only updates from bumping `version`.
- **M4. A 404 can falsely retire live links.** The not-found path (`500:308-331`) retires links and marks the row `deleted` on a Get 404. That Get uses the env `GELATO_STORE_ID` (`store-observe.ts:89-97`, `confirm-provider.server.ts`), not `r.store_id`. Delete events carry no `storeId`, so the row is matched by Gelato id alone (`500:294`). A changed or mistyped store ID, or the same id in another store, causes a false deletion with links `retired` and bypasses the price gate (`500:319-323`). Fix: put the queried store ID in the observation and require it to equal `r.store_id` before accepting `not_found`.
- **M5. The authenticated refresh path does not fail closed the way the webhook path does.**
  - (a) `runStoreRefresh` returns an error on 404 and records nothing (`store-lifecycle.ts:527`), so a dashboard delete seen only by refresh leaves verified links sellable.
  - (b) When `record_remote` moves a row to `disconnected` through all variants being `not_connected` (`500:187-189`), links stay `verified`. Only the webhook drafts them (`500:341-347`).
  - (c) The same rule may wrongly disconnect a fresh draft if Gelato reports `not_connected` for products that were never connected to a sales channel `[confirm]`.
  - Move the link side effects into `pod_store_remote_apply`. Restrict the all-off rule to `active`, or confirm Gelato's semantics.
- **M6. No cross-product guard for the same ERP variant.** `begin_create` checks only `pod_variant_links` (`300:81-86`), not other live `pod_store_variants`. Two live store products (different templates) can map the same variant before either is linked. `pod_store_link_variants` then overwrites the shared link's `product_uid` with the last caller's uid (`300:251-256`). The first product's mapping then points at a link with a different uid, and disconnecting or deleting either product drafts or retires the other's link. This conflicts with D2 (1:1). Fix: check in `begin_create` that the variant is not mapped by another live store product (or add a partial unique index), and in `link_variants` refuse when the existing non-retired link uid differs from `sv.product_uid`.

### Minor

- m1. A `store_uid_mismatch` in `record_create` keeps `gelato_product_id` on a `create_unknown` row (`300:137-139`, `165-170`), and the id survives into `create_failed`. Webhooks for that id hit `remote_apply`, which raises `store_state_invalid` (`500:148-150`), so the events fail and retry up to 20 times. Have `webhook_apply` return `ignored` for non-live states. The Gelato product stays orphaned, with no delete path.
- m2. `mark_create_failed` and `record_create` do not check the create lease in SQL (`300:210-217`). Only the TS reconcile checks it (`store-lifecycle.ts:592`). A concurrent caller could fail a row while its create is in flight, leaving an orphaned Gelato product.
- m3. On a uid mismatch, `remote_apply` returns after earlier variants in the loop have already been updated (`500:155-173`). A partial write is committed.
- m4. `last_error_code` is reset to null by any normal observation (`500:213-217`), so a `store_uid_mismatch` alert can disappear silently.
- m5. The webhook found-path lookup ignores the store when the payload has no `storeId` (`500:294`). With more than one store, `select into` takes an arbitrary row.
- m6. The `adoptable` hint is global, not per event (`500:78-80`). It only costs an extra hash, but it is misleading.
- m7. An adopted row stores Gelato's title and the hash of Gelato's HTML (`store-observe.ts:49-52`). If Gelato normalises the HTML, the D9 description reason stays set.
- m8. An event older than 30 min is `ignored` while a create lease is active (`500:368-373`). Adoption then depends only on manual reconcile.
- m9. `image_version_id ... on delete restrict` (`200:8`) permanently blocks purging that media version, even after the row is `deleted`. Check any media purge job.
- m10. Helper functions are not revoked from `service_role` (`200:194-200`), and with Supabase default privileges it can still call `pod_store_log`/`pod_store_lock`. Revoke them as `pod_events` does.
- m11. Out-of-band delete and disconnect write `pod_variant_links` directly, bypassing `pod_set_link_status`, and leave an active price with a non-verified link (`500:319-323`, `342-346`). This is intentional, but re-linking then needs the price deactivated first. Document it in `pagamentos`/`vendas` if relevant.

## Recommended SQL regression scenarios (not implemented)

1. Permission matrix: each `pod_store_*` function without its action raises `forbidden`. `anon` and `service_role` cannot execute the internal helpers.
2. Transition guard: every pair outside section 3.1 is rejected by the trigger. Include M1: `draft` plus an observed `active`/`publishing_error`, and `publish_failed` plus an observed `active`.
3. Double `begin_create` for the same (product, template) from two sessions: exactly one row, the other gets `store_duplicate`. A `create_unknown` row blocks a new create, and `create_failed` frees it.
4. M6: two templates mapping the same variant, with different uids, then link both. The second must be refused.
5. `record_create` with a stale version, a wrong uid, or a wrong variant count. On mismatch, the state is `create_unknown`, no link exists, and an event is logged.
6. `begin_action` while the lease is active raises `store_in_flight`, and succeeds after expiry. Publish with `links_synced=false` raises `store_links_pending`.
7. Open-orders gate: an order in each live state blocks it, `pending`/`shipped` do not, and an override with a reason logs an `override` event.
8. M2: disconnect/delete with an active market price, with the expected outcome documented.
9. `finish_delete` only from `deleting`. Links end `retired`, the row is `deleted`, and the Gelato ids are kept.
10. `record_remote` with an older `p_observed_at` is ignored. The same timestamp is applied. An all `not_connected` observation leads to `disconnected` and links drafted (M5).
11. Webhook: duplicate event id gives `replayed`. A missing or expired observation gives retry. `store_mismatch` gives ignored. `not_found` on a live row gives `deleted` with links `retired`. `not_found` while a delete lease is active gives retry. An unknown product gives ignored. Adopt by tag from `create_unknown` gives `draft` with variants matched by uid, and an adopt with a variant-count mismatch gives `create_unknown`.
12. M3: an echo webhook applied between `begin_action(update)` and `record_update` must not lose the pushed fields.
13. Order events through the redefined `pod_event_process`/`pod_event_confirm_target` give results identical to before (snapshot of the existing order test cases).
14. Append-only: `update`/`delete`/`truncate` on `pod_store_events` and `delete` on products/variants raise `forbidden`.

## Not reviewed

UI components, `store.functions.ts` permission pre-checks, the provider adapter and its HTTP behaviour, `store-context.ts` reads, `src/lib/shared/auth/errors.ts` messages (`check:consistency` covers the codes), and live Gelato semantics (all `[confirm]` items).
