# Gelato store sync: security review

Date: 2026-12-07. Scope: uncommitted working tree on `dev`. Static review only (no DB, no external calls, no `.env`). Review was time-boxed, so the coverage section lists what was not reviewed.

## Verdict

**No blockers. One major finding to fix before migration `20270208000500` is applied or store webhooks are turned on.** The minor findings can be fixed later or accepted with a written reason.

## Verified controls (evidence)

- Server functions: all 14 in `src/lib/erp/pod/store.functions.ts` call `guard(...)` first, using `STORE_PERMISSIONS` (`store-permissions.ts:23-38`). Publish needs only `pod.store_publish`, and `pod.store_publish` requires `pod.store_manage` (`20270208000100`). Every row action checks `store_id` against the server's `GELATO_STORE_ID` (`store.functions.ts:88-99`).
- SQL: every mutating RPC checks `has_action` before anything else. Writes use `security definer set search_path = public`, a version lock, and an append-only events table. Tables only grant `select` to `authenticated`, behind RLS on `pod.view`. Internal webhook functions are revoked from every role, `service_role` included (`500:533-537`). `pod_store_event_observe` is granted only to `service_role`. The redefined `pod_event_process` and `pod_event_confirm_target` keep their earlier service-role-only grants. No role is auto-assigned to the new actions.
- Webhook: non-POST requests get 405. The `content-length` header is checked and the body is read with a size cap. Missing or invalid config fails closed (401). The secret is checked before the body is parsed, using SHA-256 digests and a constant-time compare (`verifier.ts:46-54`). Weak or reused secrets are rejected. The event is stored before processing, with duplicate event ids deduplicated. The body is only a trigger: state comes from a server-side Get, made with the store ID from env (`gelato-provider.server.ts:200-216`). Path ids are regex-checked.
- Secrets: `GELATO_API_KEY`, `GELATO_STORE_ID` and `GELATO_WEBHOOK_SECRET` are only read in `.server.ts` code and through `readEnv`/`process.env`. They have no `VITE_` prefix. The client view (`store-context.ts:380-400`) leaves out `store_id`, `correlation_tag`, storage keys and URLs.
- Errors: provider failures are mapped to fixed pt-BR messages and `PodError` codes (`store-errors.ts:211-238`). No Gelato message body is returned or stored.
- HTML: the description is fully escaped (`store-description.ts:14-28`). The UI does not use `dangerouslySetInnerHTML`.
- Print file URL: it is signed server-side from the chosen image version's `storage_key`, and that image must belong to the product (checked in TS and in SQL `300:36-42`, `400:259-266`). The URL is not stored.

## Findings

### Major

**M1. One Get 404 permanently deletes the row and retires its variant links. The store check is skipped on this path.**
`supabase/migrations/20270208000500_pod_store_webhook.sql:308-331`, `src/lib/erp/pod/webhook/store-observe.ts:97`.
A `not_found` observation moves the row to `deleted` and sets every linked `pod_variant_links` row to `retired`. This bypasses `pod_set_link_status` and its active-price gate. It needs only one authenticated event and one 404. If `GELATO_STORE_ID` changes, or differs from `r.store_id`, every Get returns 404. Any valid store event, including one replayed with a leaked secret, would then retire live fulfilment links, and that cannot be undone. The `found` branch compares `storeId`; the `not_found` branch does not.
Fix:
- Put the store ID used for the Get into the `not_found` observation, and only apply it when it equals `r.store_id`.
- Require the 404 to be confirmed: a second Get, or an earlier event or delete op older than N minutes.
- Alternatively, move the row to `deleting` and flag it with `remote_gone` for staff to confirm, instead of retiring links automatically.

### Minor

**m1. Staff can call the RPCs that record Gelato's state directly.**
`300:274-277`, `400:309-314`.
`pod_store_record_create`, `pod_store_record_remote`, `pod_store_finish_delete` and `pod_store_finish_action` are granted to `authenticated`. A `pod.store_manage` holder can call them through PostgREST and:
- Fake Gelato state: `record_remote` with `p_source='webhook'` and status `publishing_queued` then `active` marks the row active locally without `pod.store_publish`.
- Freeze the row: a future `p_observed_at` makes every later observation be ignored (`400:112`).
- Retire links via `finish_delete` without a remote delete.
The effect is local and insider-only, but it weakens the separation between manage and publish. Fix: keep `p_observed_at` from going beyond `now()`, reject `p_source='webhook'` from `authenticated` callers, and require `pod.store_publish` when the target state is `publishing`/`active`. Alternatively, move these calls behind a server-only path.

**m2. `pod_store_finish_action` has no op or state guard.**
`400:190-213`. It clears any in-flight op lease, including a publish op, for any `store_manage` holder. Fix: require `r.op = p_action`.

**m3. The webhook secret is static and the authenticity mechanism is not confirmed.**
`verifier.ts:46-54`, `500:2`.
The secret is sent in a header and does not cover the body or a timestamp. Anyone who has it can send unlimited events with new event ids. Only one secret is supported, so rotating it causes downtime. The design is fail-closed, and the payload is only a trigger, which limits the impact. Fix: confirm the mechanism Gelato supports. Never put the secret in a query string, because it would end up in logs. Add support for two secrets during rotation.

**m4. Authenticated event floods use up the Gelato API quota.**
`handler.ts`, `store-observe.ts`. Each new event id triggers a Get. A flood using a valid secret can hit Gelato's 429 limit and block ERP actions. Fix: throttle Gets per `storeProductId` (the `fresh` window covers only one event).

**m5. The print URL lives 24 h, and bucket privacy is not verified.**
`src/lib/erp/pod/store/types.ts:58`, `print-url.server.ts:4-11`.
The lifetime matches the design (§7). The storage helper is named `mediaPublicStorage` (`storage/server.ts`), so confirm that the R2 bucket is private and has no public domain. Otherwise signing adds nothing. Consider a shorter lifetime if Gelato fetches the file when the product is created.

**m6. `store_id` is readable by anyone with `pod.view`.**
`200:172-181`. It is an identifier, not a credential, and it is useless without the API key. It does conflict with the wording in design §7. Accept it and reword §7, or exclude the column with a column-level grant.

**m7. `pod_store_begin_create` accepts `p_store_id` from the caller.**
`300:1-27`. Direct RPC calls can create rows for any store. The server functions reject rows whose store does not match. Fix (optional): store a single configured store ID in a settings table and check against it in SQL.

**m8. The untyped DB shim.**
`src/lib/erp/pod/store-db-untyped.ts:39-43`. It uses the user-scoped client (RLS and `has_action` still apply), table and RPC names come from constants, and outputs are validated with zod. Remove it after `npm run db:types`.

**m9. The adopt observation stores Gelato's title in `pod_events.store_observation`.**
`500:100-118`. The title comes from the server-side Get, not the payload, and only `pod.view` can read it. Note this in design §7.

## Not reviewed (time-boxed)

- `store-lifecycle.ts` publish, update, delete and reconcile flows; `store-precheck`, `store-image-candidates`; the Gelato update body (`mapping.ts`).
- The full `normalize.ts`; `check-consistency.mjs`; UI components and hooks beyond a grep for HTML sinks, URLs and ids; tests.
- Internals of `pod_link_variant` and `pod_set_link_status`; the `pod_events_guard` column rules; the R2 bucket configuration; CSRF handling of TanStack server functions (project-wide).
