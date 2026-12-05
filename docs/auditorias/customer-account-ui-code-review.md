# Customer account UI (PR6) code review

Verdict: APPROVE WITH CHANGES. No blocking defect found. Four minor items to fix or accept explicitly.

Validated: `npx vitest run src/lib/site/shop` 17 files / 236 tests pass. `npm run typecheck` has one error, in `src/lib/erp/payments/disputes/disputes.test.ts:56`, outside this scope. No account file has type errors.

## Findings (ranked)

1. Medium: `src/components/site/shop/code-entry.tsx:3` imports `AccountMessage` from `shop/account/`.
   - Shared `/track` code now depends on the account folder, which inverts the layering.
   - `AccountMessage` renders an always-present `role="alert"` region (`account-message.tsx:24`), so `/track` gains an announced error. This is an a11y improvement, not a regression.
   - Recommendation: move `AccountMessage` to `shop/` (shared), or keep `CheckoutField error`.
   - Check that `code-entry.test` covers the `aria-describedby` / `aria-invalid` wiring.
2. Low: `src/components/site/shop/account/code-step.tsx:56-60`, step-up auto-request on mount.
   - The `useRef` guard survives the StrictMode double effect, so one request is sent in dev.
   - A page refresh or back navigation resends the email each time. The cooldown restarts at 60 s locally, so it does not reflect the server rate limit.
   - Failures are swallowed (`.catch(() => undefined)`), and no notice says a code was sent (`notice` is only set on manual resend).
   - Recommendation: show `texts.sent` or an error after the auto-request.
3. Low: `code-step.tsx:98-104`, `window.setTimeout` for focus has no cleanup. It is harmless, but it could be replaced with a ref or `autoFocus` on error.
4. Low: `src/components/site/shop/account/order-detail.tsx:46` uses `ShopLoadingVariant.Cart` as the loading skeleton for an order. This is semantically odd; add an Orders/Order variant.
   - The `query.isError` branch (line 41) renders `ShopError` with no heading or shell, so the page has no `h1` on failure.
5. Low, dead code: `account-paths.ts:11` `ACCOUNT_SETTINGS_PATH` has no route or consumer (grep shows only the definition). Remove it, or confirm it is a PR7 placeholder.
6. Low: `account-paths.ts` `safeReturnTo` accepts `/account/sign-in*` paths.
   - `signInHref` strips them, but `code.tsx` and `guardCodeRoute` honour them, so a crafted `returnTo=/account/sign-in/code?purpose=reset` causes an extra hop.
   - There is no infinite loop: the nested hop has no `returnTo` and falls back to `/account` or `/account/reset-password`. Consider rejecting auth paths in `resolveReturnTo`.
7. Info: `password-field.tsx:62` has a constant `aria-label={texts.show}` with `aria-pressed`. This is valid, and the `hide` key was removed consistently in the pt, en and es blocks and the interface. The imperative `input.type = "password"` on submit (line 35) races benignly with the React `type` prop.
8. Info: the `OrdersList` and `OrderDetail` queries use `gcTime: 0`, which prevents cross-user cache leaks. Sign-out only touches `AccountSession` (`account-nav.tsx:34-35`). This is acceptable because of `gcTime: 0`. Add `removeQueries` for the Account* keys on sign-out for defence in depth.

## Verified OK

- Guard flow, with no loops:
  - `_auth` redirects anonymous users to `signInHref(location.href)`, which strips sign-in `returnTo`.
  - `reset-password` redirects to `stepUpHref`.
  - `decideCodeRoute` and `guardCodeRoute` return Stay, StepUp or Redirect correctly. The tests cover all four cases.
- Public routes (`sign-in`, `sign-up`, `forgot-password`, `password`) call `redirectWhenSignedIn`. `returnTo` always goes through `safeReturnTo`, and `accountHref` / `toPublicPath` is applied.
- The Google callback route is a thin server handler. It is not reviewed in depth, because the logic lives in `account-google-server.server.ts`.
- `useFinishSignIn` invalidates `AccountSession` and then does a hard navigation. `useSessionExpiry` is guarded against unmount. `useAccountRun` has a re-entrancy guard.
- `AccountState` and `ForgotPasswordForm` focus management is correct. The live region is mounted before its content.
- No comments in the reviewed files (grep). Design tokens are used (`tinta`, `terracota-escura`, `borda`).
- Texts: the interface `ShopTexts` forces key parity for pt, en and es (typecheck passes). Register of the touched keys is consistent with the file (pt-PT "palavra-passe").
- `routeTree.gen.ts` is tracked and unchanged in `git status`, with account routes present (119 matches). I did not review it line by line.

## Not reviewed

`track-form`, `tracking-order-view`, `shop-header-links` diffs beyond the `AccountLink` snippet, `shop-states`, `shop-styles`, `layouts.tsx`, `tracking-status.ts`, `account-nav`, `password-form`, `password-sign-in-form`, `google-button`, `order-row`. Also not reviewed: the full shop-texts account block (parity by type only), the test files other than `account-auth-flow.test`, and any browser or manual verification.
