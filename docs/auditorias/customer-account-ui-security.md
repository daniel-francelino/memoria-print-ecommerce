# Customer account UI and wiring (PR6): security review

Date: 2026-12-03. Scope: account routes under `src/routes/(site)/_store/account/**`, the Google callback route, `src/components/site/shop/account/**`, `code-entry.tsx`, `track-form.tsx`, the account lib files and the client/server boundary. This was a static review only. Nothing was executed against a running app.

## Findings (by severity)

### M1. Before hydration, forms submit natively and can put the new password in the URL
- `password-form.tsx:76` is a `<form onSubmit>` with no `method`. Its `PasswordField` inputs are named (`new-password`, `confirm-password`, `:81,:91`; `name` is applied in `password-field.tsx:52`). The route `_auth/reset-password.tsx` is SSR-rendered. If the user presses Enter before hydration, or if JS fails to load, the browser does a native GET to `/account/reset-password?new-password=...&confirm-password=...`. The plaintext password then ends up in browser history, Cloudflare/server access logs and analytics.
- The same pattern puts an e-mail address (PII) in the query string in `sign-in-chooser.tsx:56`, `forgot-password-form.tsx:56` and `track-form.tsx:65` (`track-email`, plus `track-code`).
- `code-step.tsx` is not affected because it renders nothing until `ready` (`:79`).
- Fix: add `method="post"` to every form that has credential or PII fields, as `password-sign-in-form.tsx:75` already does. Optionally, disable the submit button until hydration.

### L1. Account pages do not set `no-store` on the route itself
- The no-store header comes only as a side effect: `markNoStore()` runs inside `getAccountSession` during SSR `beforeLoad`, and h3 merges event headers into 2xx responses. In `account-public-guard.ts:16,24` the call is wrapped in `.catch(() => null)`, so when the session lookup throws, the header may be missing. This is a hypothesis; I did not check it at runtime.
- Fix: add an explicit `headers: () => ({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" })` on the account routes, as `(erp)/o.$token.tsx:44-46` does.

### L2. Opening the step-up URL automatically sends a code e-mail
- `code-step.tsx:65-69` calls `requestStepUp` on mount whenever a signed-in user without step-up opens `/account/sign-in/code?purpose=reset`. Each page load sends a new e-mail. A third-party link can trigger this with a top-level navigation; it cannot be done cross-site via the server fn, because `callerOf` checks the origin.
- Impact is limited: `runRequestStepUp` (`account-credentials.ts:291-306`) enforces global, per-IP and per-session caps and returns a uniform `sent`.
- Fix (optional): require a click ("Send code"), or skip the automatic send when a step-up code was issued less than `RESEND_COOLDOWN_SECONDS` ago.

### L3. The callback redirect origin can still fall back to the request host (carried over from slice-3 L7)
- `account-google-server.server.ts:80`: `originOf() ?? own`. In production without `SITE_URL`, the `Location` header is built from `request.url`. The risk is low behind Cloudflare.
- Fix: in production, redirect to a relative `Location`, or fail closed when `SITE_URL` is missing.

### L4. The flow e-mail stays in plain text in `sessionStorage`
- `account-flow-storage.ts:8-9` stores only the trimmed e-mail under `memoria-account-flow-email`. No code, token or password is stored. It is cleared after a successful verify (`code-step.tsx:105`) and on "use another e-mail" (`:128`), but not when the user abandons the flow. Any XSS can read it, and it lasts for the life of the tab.
- Fix (optional): clear it on sign-in success through the other paths, or store only the masked form plus a server-side flow handle.

### Info
- **I1, POST fallback:** a pre-hydration POST from `password-sign-in-form.tsx:75` falls through to SSR. `createStartHandler.js:483-497` has no POST handler, so it runs `executeRouter` and returns 200 with the page. The password stays in the body and is ignored. Nothing reaches the URL. Reloading shows the browser's "resubmit" prompt.
- **I2, no CSP site-wide:** there is no CSP, `frame-ancestors` or `X-Frame-Options` (no matches in `src`), so account pages can be framed (clickjacking risk on the sign-out and password forms). No third-party scripts were found in the account components. This gap applies to the whole app, not just PR6.
- **I3, Google flow drops `returnTo`:** the callback redirects to the fixed paths `GOOGLE_*_PATH` (`account-google.ts:43-46`). This is safe. `GOOGLE_LINK_PATH` (`/account/link`) and `GOOGLE_SETTINGS_PATH` (`/account/settings`) have no route files under `_store/account/`, so the "pending" and "linked" outcomes currently go to a 404. This is functional, not security.

## Verified as sound
- **Open redirect:** `safeReturnTo` (`account-paths.ts:29-44`) accepts only a single leading `/`. It rejects `//`, backslashes and control characters, checks the URL resolves on the placeholder origin, keeps the path inside `/account`, drops the hash and caps length at 512. It runs at every sink:
  - search parsing (`account-auth-flow.ts:42`)
  - server `redirect({ href })` (`account-public-guard.ts:16,26`, `_auth/route.tsx:12` via `signInHref`, `reset-password.tsx:14` via `stepUpHref`)
  - `window.location.assign` (`use-finish-sign-in.ts:11`, whose callers pass `resolveReturnTo` or `destinationAfter*`)
  - `router.navigate` (`password-form.tsx:56,60`, `account-nav.tsx:36`)

  `google-button.tsx:21` assigns a URL that the server builds.
- **Step-up gating:** `decideCodeRoute` (`account-auth-flow.ts:116-123`) sends signed-in users away from the code page except for reset without an active step-up. `reset-password.tsx:12-15` requires `stepUpActive`. `verifyStepUp` resolves the account from the cookie; no e-mail comes from the client.
- **`callerWithoutOriginCheck`:** it is used only in `account-google-server.server.ts:82` and inside `callerOf` (`account-server.server.ts:35-38`). No `*.functions.ts` file uses it directly. The callback is protected by the state and PKCE cookie (`__Host-mp_oauth`, httpOnly, `SameSite=Lax`, 600 s), which slice 3 reviewed. Lax is required here for the top-level GET coming from Google.
- **Cookie merge on the 302:** `start-server-core/request-response.js:17-25` appends the event `Set-Cookie` values to non-2xx responses. h3 `prepareResponse` returns non-ok responses unchanged (`h3-v2 ...mjs:244`), so cookies are not duplicated. The response also sets `Cache-Control: private, no-store` explicitly (`account-google-server.server.ts:75`). Session cookie: `__Host-` prefix, httpOnly, Lax, `Secure` in production.
- **Enumeration (UI):** the chooser, forgot-password and "use code" paths all call `requestAccountCode` and take the same branch whether the account exists or not. Failed password sign-in shows one generic `texts.password.invalid`. Code failures map to `invalid` or generic only (`code-step.tsx:123`). Server timing floors (`withFloor`) were covered earlier.
- **Password toggle:** the field defaults to `type=password`, is set back to password on submit in the capture phase (`password-field.tsx:31-41`), is a `type="button"` with `aria-pressed`, uses the correct `autocomplete` values and has `maxLength` 128.
- **Rendering:** there is no `dangerouslySetInnerHTML` in scope (the only match is `shared/ui/chart.tsx`). Server messages are shown as React text (`account-message.tsx:34`), and the UI mostly swaps them for local texts.
- **Client bundle:** server-only modules (`*.server.ts`, `service.server`) are imported only by `*.functions.ts` handlers and the callback route. Components contain no `process.env` or service-role references. `account-functions-boundary.test.ts` exists. Every state-changing function is `POST` and goes through `callerOf`/`isSameOrigin`, and the CSRF middleware covers server fns (`start.ts:78-80`).
- **Indexing:** every account route sets `robots: noindex`.

## Not reviewed
- Built client bundle output (I did not run `vite build` or inspect the bundle).
- Runtime confirmation of the no-store and Set-Cookie headers (a browser or curl check is still needed).
- `account-nav.tsx`, `orders-list.tsx`, `order-detail.tsx`, `use-session-expiry.ts` beyond a grep pass.
- `account-google.ts` and `runGoogleCallback` internals (slice 3 covered them), and the SQL.

## Verdict
**Pass with fixes.** No blocker was found. Fix M1 (`method="post"` on the reset-password, chooser, forgot-password and track forms) before release. L1 to L4 are hardening work and can be scheduled.
