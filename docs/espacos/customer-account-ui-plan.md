# Customer account: UI plan (slice PR6)

Audience: developer implementing PR6. Status: proposta. Behavior, limits and server fns are in `customer-account-architecture.md` §3-§6 and `customer-area-product.md`; this doc defines layout, components, states and a11y only. No production code was changed.

PR6 scope: S1, S2, S3, S4, S5, S7, S9, S10, S15, S17 and the `account` block in `shop-texts.ts`. S6, S11-S14, S16 are laid out lightly (section 7) so the shell and patterns do not change later.

## 1. Evidence (what exists)

- `/track` (`src/routes/(site)/_store/track.tsx`): `max-w-xl` column, `h1 font-display text-3xl text-tinta`, lead `text-tinta-suave`, `head` with `noindex`, copy via `useShopTexts().track`.
- `track-form.tsx`: `CheckoutField` inputs, `siteButtonClass("md")`, a `run()` wrapper (busy guard, catch -> generic message), `role="status"` message, code input already `inputMode="numeric" autoComplete="one-time-code" maxLength=6`, submit disabled until `/^[0-9]{6}$/`. It has a local `OrderSummary` (not the shared `order-summary.tsx`).
- `checkout-field.tsx`: Label + Input (`min-h-11`), `aria-invalid`, `aria-describedby`, error text `text-terracota-escura`. Id prefix is `checkout-`; accepts any input props.
- `shop-states.tsx`: `ShopLoading` (variants Grid/Cart/Checkout/Product; role=status + sr-only), `ShopError` (role=alert, icon plus text, retry link), `ShopEmpty` (generic title/lead from `state.*`).
- `shop-styles.ts`: `shopLinkClass`, `shopMutedLinkClass` (both min-h-11), `shopControlClass`, `shopSkeletonClass` (motion-reduce aware).
- Header: `ShopBagLink` in `components/site/render/layouts.tsx:123`, circle button `size-11 rounded-full border-borda` (`bagButtonClass` in `shop-header-links.tsx`), hidden when the shop is closed (`useShopOpen`).
- Shell: `shop-shell.tsx` body is `max-w-6xl px-6 py-12`; the `_store` layout supplies header/footer, so account routes just render a column.
- `shop-texts.ts`: `ShopTexts` interface + three objects `pt`, `en`, `es`, exported as `shopTexts: Record<Language, ShopTexts>`; functions allowed for plurals (`items(count)`). `shared/ui` has `input-otp`, `alert`, `alert-dialog`, `dialog`, `checkbox`, `skeleton`, `separator`, `badge`.

## 2. Common design rules

- **Routes** under `src/routes/(site)/_store/account/`: public screens as siblings; signed-in screens under a pathless `_auth` layout. All `head` = `{title from texts, robots noindex}` as `track.tsx`.
- **Shell** `account-shell.tsx`: `mx-auto flex w-full flex-col gap-6`; `max-w-md` for auth screens (S1-S5, S7), `max-w-3xl` for signed-in screens. Mobile-first single column, `px-6` from the store body, works at 360 px. No card chrome on auth screens (matches `/track`); use `border-borda` hairlines to group on signed-in screens. Tokens only (`tinta`, `tinta-suave`, `terracota-escura`, `areia-*`, `borda`); no raw colours.
- **Headings:** one `h1 font-display text-3xl`, programmatically focusable (`tabIndex={-1}`); on route change and on step change (S1 -> S3) move focus to the new `h1`. Lead `text-tinta-suave`.
- **Buttons:** primary `siteButtonClass("md")` full width on mobile (`w-full sm:w-auto`); secondary = outline variant built from the same tokens (`rounded-full border border-borda text-tinta min-h-11`), added once to `shop-styles.ts` as `shopSecondaryButtonClass` (second use: Google button, step-up cancel). Text links `shopLinkClass`/`shopMutedLinkClass`.
- **Messages:** one `AccountMessage` (`components/site/shop/account/account-message.tsx`) wrapping `shared/ui/alert`-style tokens: icon + text (never colour alone), `role="status"` for info/sent, `role="alert"` for errors; `aria-live` region stays mounted so updates are announced. Error text also linked to its field via `aria-describedby` through `CheckoutField.error`.
- **Forms:** `noValidate` is not used; native `required`/`type=email` plus zod on submit; busy disables the submit, shows `busy` text, and ignores re-submit (reuse the `run()` guard; extract to `use-form-run.ts` only if S1/S3/S4/S7 share it, which they do).
- **Reduced motion:** no new animation; skeleton already honours `motion-reduce`.
- **Copy:** `account` block in `ShopTexts` (section 8). Tone: invite, no "compre/promoção/exclusivo". All server messages are constants; the UI shows the server `message` for `sent` and its own text for failures (section 5).

## 3. Components

Reuse as is: `CheckoutField`, `ShopLoading`/`ShopError`/`ShopEmpty`, `OrderTimeline`, `order-summary.tsx` (check it can render a `TrackingOrder`; otherwise lift the local `OrderSummary` from `track-form.tsx` into a shared `tracking-order-view.tsx` used by `/track`, S10 and `/shop/thanks`-style views, with `/track` output unchanged), `formatMoney`, `siteButtonClass`, `shopLinkClass`, `useShopTexts`.

New (all under `src/components/site/shop/account/`, per architecture §5; each used in at least two screens):

| Component | Used by | Notes |
|---|---|---|
| `account-shell.tsx` | all | width variant prop, `h1` focus handling |
| `account-message.tsx` | all | status/alert region |
| `code-entry.tsx` | S3, S6, S13, step-up | extracted from `track-form.tsx` code form; see section 4 |
| `password-field.tsx` | S4, S7, S11 | `CheckoutField` + show/hide toggle button (`aria-pressed`, name from `password.show/hide`, 44 px target) |
| `sign-in-chooser.tsx` | S1, S2 | email + method actions |
| `order-row.tsx` | S9 | one order list item |
| `account-state.tsx` | S15 | generic expired/locked/rate-limited/error page |
| `account-nav.tsx` | signed-in layout | small link row (Orders, Settings, Sign out) |

Header: `ShopAccountLink` next to `ShopBagLink` (section 6).

## 4. Screens in PR6

Common flow state for the e-mail between S1 -> S3 and S5 -> S3: kept in `sessionStorage` (not URL), cleared on success. If S3 opens without it (reload in a new tab), show the e-mail field again (S3 doubles as "enter e-mail, then code") instead of an error.

### S1 Sign in `/account/sign-in`
- Layout (mobile order): h1, lead, e-mail field (`type=email autoComplete="username webauthn"`? use `autoComplete="username"` so password managers bind the e-mail to the password on S4; `inputMode=email`, `autoCapitalize=none`, `spellCheck=false`), primary "Continue with e-mail code", then a divider with text "or" (`separator` with text, not an empty line), secondary "Continue with Google" (hidden if the owner disables Google), muted links "Use a password instead" (-> S4, carries the e-mail), "Forgot password" (-> S5), "New here? Create account" (-> S2).
- Why one e-mail field: the chooser decides the path; typing the e-mail once reduces friction. The password path is a link, not a competing primary, so e-mail code stays the default.
- States: idle; busy (button text); `?error=oauth` banner (`AccountMessage` alert, generic); rate-limited returns the normal "sent" answer, so no distinct UI; already signed in -> `beforeLoad` redirect to `/account` (or `returnTo`).
- Google button: a real `<button>` that calls `startGoogleAuth` and does `window.location.assign(url)`; label states it leaves the site is not required; nothing leaves before click.

### S2 Sign up `/account/sign-up`
- Same column as S1: e-mail, terms line ("By continuing you accept the terms and privacy policy" with links to existing legal pages; plain text with links, not a checkbox, unless the owner/lawyer requires an explicit one, then `shared/ui/checkbox` with label and error), primary, Google, "Already have an account? Sign in".
- Submits the same `requestAccountCode`; same message as S1 (existing e-mail behaves as sign-in). After verify with `next=set_password` show the optional password step (S7 variant with a "Skip for now" secondary button).

### S3 Code entry `/account/sign-in/code?purpose=login|reset`
- Layout: h1 by purpose (`code.title.login|reset`), help text "We sent a 6-digit code to {masked e-mail}. It lasts {n} minutes." (minutes from server/settings, never hardcoded), code field, primary "Confirm", row: "Resend code" (disabled with visible countdown text during the cooldown, e.g. "Resend in 45 s"; countdown is text updated at most every second and not announced each tick, announce only when it becomes available) and "Use another e-mail" (back).
- Code field: single `CheckoutField`: `inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6}`, `name="code"`, large type (`text-2xl tracking-[0.4em] text-center` is fine, keep `font-sans`), `autoFocus` on mount, strip non-digits and spaces on change and paste, auto-submit not used (explicit button; avoids accidental burn of attempts). Keep a single input instead of `input-otp` slots: autofill from SMS/e-mail and password managers works on a single `one-time-code` field and screen readers read it as one control. The existing `track-form.tsx` code form is the source to extract; `/track` must behave the same after extraction (same `CODE_PATTERN`, same disabled rule).
- States:
  - `invalid`: one message "That code did not work. Check it or ask for a new one." Attempts left never shown. Field keeps value selected for retyping; focus returns to the field.
  - `expired`: message + resend button promoted to primary.
  - `locked/rate-limited`: generic S15-style message inline ("Too many attempts. Try again later."), no timer, no remaining time. Submit stays enabled only if the server can answer; otherwise show the message and disable until the user edits.
  - Resend always answers the normal "sent" text (enumeration safe).
- Success: `reset` -> S7; otherwise `returnTo` (allowlisted `/account/**`) or `/account`.

### S4 Password sign in `/account/sign-in/password`
- Fields: e-mail (prefilled from S1, `autoComplete="username"`), password (`autoComplete="current-password"`, show/hide). Primary "Sign in". Below: "Send me a code instead" (secondary, -> S3 with the e-mail), "Forgot password" link.
- A real `<form method="post">` with `name`s `email`/`password` and visible labels so password managers detect it; no fake or hidden fields; paste allowed; no `maxLength` below 128.
- States: one generic failure for wrong password, unknown e-mail and locked ("E-mail or password incorrect. You can also sign in with an e-mail code."), always with the code button visible next to it. Never differentiate by text, icon, field highlight or delay. Failure keeps the e-mail, clears the password, focuses the password field. Turnstile slot reserved below the fields if adopted (owner decision); render nothing now.

### S5 Forgot password `/account/forgot-password`
- E-mail field, primary "Send code", then on submit replace the form with `account-message` "If this e-mail can be used, we sent a code" and navigate to S3 (`purpose=reset`) after the user presses "Enter code" (no auto-redirect timer). Works for accounts without a password: copy says "set a new password" so it fits both.

### S7 Set/reset password `/account/reset-password` (signed in, step-up required)
- Fields: new password (`autoComplete="new-password"`, show/hide, `minLength=10 maxLength=128`), confirm (`new-password`). Policy hint always visible above the fields ("10 or more characters. Longer is better. Paste is fine."), linked with `aria-describedby`. Optional advisory strength text (not colour-only, `role=status`, debounced), never blocks submit; the server enforces.
- Errors: `policy.short|common|mismatch` under the right field; mismatch checked on submit and on blur of confirm. Step-up expired -> redirect to S3 `reset` with `returnTo`. Success -> `/account` with a status message "Password saved. Other devices were signed out."
- Guard: reachable only when the session has `stepUpActive`; otherwise redirect as above.

### S9 Orders `/account` (guard layout)
- Layout: h1 "Your orders", muted line with the signed-in e-mail; list of `order-row`: each a single link/card (`min-h-11`, whole row clickable, one link per row to avoid repeated link names) with order number (`font-display text-xl`), date, status as text badge (reuse `track.statuses`, text always shown), item count, total right-aligned (`formatMoney` with order currency). Mobile: stacked (number + status on top, date/items below, total at row end); `sm+`: two columns. `<ul>` with `aria-label`.
- Below the list: "Load more" button (cursor; keeps focus on the first new row after load); muted "Need help? Talk to us" link (CAP-4, label "Fale connosco").
- States: loading `ShopLoading` (add a `ShopLoadingVariant.Orders` rows skeleton, 3 rows, in `shop-states.tsx`); empty (`ShopEmpty`-style with account copy: title, hint "Orders placed with another e-mail are not shown here.", link to the collection index); error `ShopError` with retry; load-more error inline retry without losing rows.
- Account nav (Orders | Settings | Sign out) above the list: horizontal links that wrap at 360 px; current route `aria-current="page"` (plus underline, not colour only). Sign out is a button that calls `signOutAccount`, then goes to `/account/sign-in`; on `ok:false` still redirects, with a notice.

### S10 Order detail `/account/orders/$number`
- Back link "Your orders" (`shopMutedLinkClass`), order number `h1`, then the same view as `/track` (timeline, lines, charges, total) via the shared tracking order view so wording and fields match. Support link "Fale connosco".
- States: loading (Cart-variant skeleton); `not_found` identical for foreign/unknown: `account-state` with "We could not find this order" and a link back to the list; error with retry. `$number` param is validated (1..40 digits) before the call; invalid -> same not-found.

### S15 Error, expired and locked `account-state.tsx`
- Props `kind: "expired" | "locked" | "rateLimited" | "generic" | "notFound"`, renders `h1`, one sentence, primary action (back to sign in, retry or orders). Never shows remaining time, e-mail existence or internals. Also used inline (S3/S4) in a compact form. `rateLimited` and `locked` share the same text on purpose.

### S17 Header entry (see section 6) and bag hint
- Bag page: optional muted line "Have an account? Sign in" linking `/account/sign-in` (no prefill, no change to checkout, bag or cart code). Only render if it needs no edit to checkout-critical files; if it does, defer (CA-8).

## 5. Enumeration-safe messaging

| Situation | Text kind | Shown on |
|---|---|---|
| Code requested (any e-mail, rate-limited or not) | server `sent` message, identical | S1, S2, S3 resend, S5, S13 |
| Wrong/expired/burned code | `code.invalid` (expired adds resend) | S3 |
| Wrong password, unknown e-mail, locked | one `password.invalid` | S4 |
| Daily/IP caps, guarded mode | `state.rateLimited` (same as locked) | S3, S4 |
| OAuth failure of any kind | `error.oauth` | S1 |
| Other order / missing order | `notFound` | S10 |

Rules: same markup, same focus behavior, same element order for each pair; do not vary button states or timing in the UI (no "checking" delay differences); client never echoes whether an e-mail is registered; the e-mail shown on S3 is masked (`d***@gmail.com`) and the mask is computed from the typed value, not from the account.

## 6. Guards, redirects, header entry

- `_auth` layout `beforeLoad`: call `getAccountSession` (server fn). Not signed in -> `redirect({ to: "/account/sign-in", search: { returnTo: <path> } })`. `returnTo` is accepted only if it starts with `/account` and not `//` or a scheme; else dropped. Session also provides locale; `Cache-Control: no-store` is a server item.
- Public auth screens `beforeLoad`: signed in -> redirect to `returnTo` (validated) or `/account`. The OAuth callback and S3 success follow the same `returnTo` helper (single function in `account-paths.ts`, used server and client).
- Session expiry during use: any account fn returning `unauthenticated` -> redirect to sign-in with `returnTo` and an `expired` message (no countdown, no auto-redirect timer without notice).
- Header entry: add `ShopAccountLink` in `shop-header-links.tsx`, rendered right before `ShopBagLink` at `layouts.tsx:123` (the only edit outside `account/`). Same circle button as `bagButtonClass` (`size-11`, 44 px), `User` icon from lucide, `aria-label` = `header.account` (signed in) or `header.signIn`. It is a plain link (`/account` or `/account/sign-in`). State comes from a cached `useAccountSession` query (staleTime ~60 s) and never blocks render: until loaded or on error, render the sign-in link (a signed-in user landing there is redirected). Hidden when the shop is closed, same condition as the bag (`useShopOpen`), so the closed-market store shows no account entry [confirm with owner if accounts should be reachable while closed]. Language-prefixed routes: use the existing public-path helpers (`toPublicPath`) for hrefs; add `ACCOUNT_PATH` constants next to `TRACK_PATH`.
- Minimal/unavailable header frame: no account entry.
- Footer/track: `/track` stays; add a muted link from S9 empty state to `/track` is not needed.

## 7. Later screens (layout only, so patterns stay consistent)

- **S6 link `/account/link`:** S3 layout with `purpose=link_google`; help text names the masked account e-mail and says "confirm it is your account". Expired flow -> `account-state` with restart-Google button.
- **S11 Settings `/account/settings`:** `max-w-3xl`, sections as `<section aria-labelledby>` separated by `border-borda`: E-mail (value + "Change"), Language (`select` of active locales; `version` conflict -> `AccountMessage` with reload action), Sign-in methods (list rows: name, state, Add/Remove; e-mail code row says "Always available", no remove button), Password, Active sessions (S12), Privacy/data request, Sign out. Anchors per section; on mobile each row stacks label above action.
- **Step-up dialog** (`step-up-dialog.tsx`, `shared/ui/dialog`, focus trapped, returns focus to the trigger): two radio choices "Send me a code" / "Use my password" (the latter only if a password exists), then `code-entry` or `password-field`. Expired step-up reopens it and retries the action once.
- **S12 Sessions:** `<ul>` rows: label, country, created, last seen, "This device" text badge (no button on it). Revoke = confirm via `alert-dialog`. "Sign out all other devices" button needs step-up.
- **S13 Change e-mail:** field then `code-entry` (purpose `change_email`) with the warning "Your orders follow your e-mail" above the field; identical "if usable, we sent a code" answer.
- **S14 Erase `/account/settings/erase`:** two lists "What we delete" / "What we keep and why" (plain `ul`), `checkbox` with label, destructive-looking but token-only button (`terracota-escura`, text "Delete my account"), step-up before enabling; `alert-dialog` final confirm; done screen `/account/erased` with link to the home.
- **S16 Claim CTA:** one `claim-account-cta.tsx` card on thanks/tracking view: title, one sentence, `siteButtonClass("md")` link to S2; no prefill unless the view model already carries the e-mail.

## 8. `shop-texts.ts` account section

Add to `ShopTexts`: `nav.account` and `nav.signIn` (header), and a top-level `account` block, filled for `pt`, `en`, `es` (all three required by the type). Shape (nested, as `track`):

`account: { title: {signIn, signUp, forgot, code, password, resetPassword, orders, orderDetail, settings}` (document titles, ` | Memoria Print` suffix as `track.title`), `email`, `emailHint`, `password: {label, show, hide, invalid, useCode, forgot}`, `newPassword`, `confirmPassword`, `policy: {hint, short, common, mismatch}`, `method: {code, password, google, or}`, `link: {forgot, signUp, hasAccount, usePassword}`, `terms`, `code: {title: {login, reset, linkGoogle, changeEmail}, help(email, minutes), label, confirm, resend, resendIn(seconds), another, invalid, expired}`, `sent` (fallback only; server `message` wins), `submit/busy`, `orders: {heading, signedInAs(email), empty, emptyHint, emptyCta, total, items(count), loadMore, loadError, support}`, `orderDetail: {back, notFound}`, `nav: {orders, settings, signOut}`, `signOutFailed`, `state: {expired, locked, rateLimited, generic, retry, backToSignIn, notFound}`, `error: {oauth}`, `passwordSaved`.

Rules: reuse `track.statuses` for order status via `TRACKING_STATUS_KEYS` (no second map); plurals/params as functions; no hardcoded minutes (pass from server). pt = pt-PT per store direction (final register is an owner decision, section 10 of the architecture doc); keep wording short for 360 px. Server `*_MESSAGE` constants remain in `account-types.ts`.

## 9. Accessibility checklist (all PR6 screens)

- Every input has a visible `<label>` (via `CheckoutField`); no placeholder-as-label; errors linked with `aria-describedby`, `aria-invalid`.
- Autocomplete: e-mail `username` (S1, S4) / `email` (S2, S5, S13); password `current-password`; new/confirm `new-password`; code `one-time-code` + `inputMode=numeric`.
- Focus: new `h1` on route/step change; first invalid field on failed submit; code field on S3 mount; focus restored after dialogs; visible ring (`focus-visible:ring-ring`, already in shared classes).
- Live regions mounted before content changes; no per-second announcements for the resend countdown.
- Targets at least 44 px (`min-h-11`, `size-11`); order rows full-row link.
- State not by colour alone: icon + text for errors, `aria-current` plus underline for nav, text badge for status and "This device".
- No auto-redirect timers; no content shift on message appearance beyond a reserved min-height for the message region on auth forms.
- Works at 360 px: single column, buttons full width, long e-mail wraps (`break-all` on the displayed e-mail), no horizontal scroll.
- Screen-reader: password toggle uses `aria-pressed` and a stable name; do not set `type` toggling that loses typed value; password managers must still see `type=password` on submit.

## 10. Steps (PR6 slicing)

1. Texts: `account` block + `nav.account/signIn` in the interface and `pt`/`en`/`es`; typecheck. Risk low.
2. Shared pieces: `shopSecondaryButtonClass`, `ShopLoadingVariant.Orders`, extract `code-entry.tsx` from `track-form.tsx`, extract shared tracking order view if needed. Acceptance: `/track` renders and behaves exactly as before (manual in pt/en/es).
3. Account shell, message, password-field, `account-paths.ts` (returnTo helper), `account-state`.
4. Public screens S1, S2, S5, S3, S4 (routes + components, wired to the server fns from the earlier PR).
5. Guard layout `_auth`, S7, S9, S10, account nav and sign out.
6. Header `ShopAccountLink` (S17) and the bag hint if it needs no checkout-file change.

Each step: `npm run typecheck`, `npm run lint`, `npm run format:check`; step 2 and 6 touch shared store files, so check `/track`, the header and bag in the browser.

## 11. Verification (`design-review`)

- Viewports 360, 768, 1280, in pt/en/es: S1, S3 (all states), S4 (failure), S7 (each policy error), S9 (loading, empty, list, load more), S10 (found, not found), header icon signed in/out, closed-shop header.
- Keyboard only through S1 -> S3 -> S9; screen-reader names on password toggle, code field, nav current page.
- Mobile browsers: SMS/e-mail code suggestion appears on S3; password manager offers save on S4 and S7.
- Enumeration: compare DOM and focus for known vs unknown e-mail on S1, S4, S5.
- Static: no raw colours, no cross-space imports (ESLint), `robots noindex` on every account route, routes absent from the sitemap.

## 12. Open questions (owner/product)

1. Show the account entry while the shop is closed to buyers (markets closed)? Default here: hidden with the bag.
2. Explicit terms checkbox on sign-up or notice text only (legal).
3. Google button visible at launch (needs client and consent text) or hidden by config.
4. Language register of account copy (pt-PT vs pt-BR) and the en/es wording review.
5. Turnstile on the request form: reserve the slot or not.
6. Does `/shop/thanks` carry the buyer e-mail for the S16 prefill?
7. "Have an account?" hint on bag: allowed only if it touches no checkout/cart file; confirm acceptable.
