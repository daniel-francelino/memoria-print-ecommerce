# Market restructure, Phase A step 7: storefront review

Scope: country selector, `discardCart`, terms locale, market cookie (`docs/espacos/market-restructure.md` sections 6, 8). Read-only review; nothing executed (no DB, no build, no tests run).

**Verdict: Pronto com ajustes.** No money-loss, duplicate-order or spoofable-price blocker. Four Medium items to fix before release.

## Verified safe (evidence)

1. **Server never takes the market from the browser cookie for pricing.** Checkout reads the market from the cart row (`shop_checkout_begin`, `20270203000300_market_restructure_global_cap.sql`: `m` is loaded via `cart.market_id`). The cart is created by `createCart(createInMarket)` -> `shop_cart_create` -> `shop_cart_gate(p_market)` (`cart-core.server.ts:75-82`; `shop_cart_create`/`shop_cart_add` run the gate and `cart_market_mismatch` check). `addToCart` still accepts `marketId` from the client (`cart.functions.ts:~38`), but it is gated server-side (open, not paused, `offers`) and compared with the cart's market. A tampered `memoria-print-market` cookie or localStorage value cannot price in a closed market.
2. **The cookie is read server-side in one place only**: `marketCookieLanguage` (`public.functions.ts:~47-55`). The value is only compared with `market.countryCode` of the open list (`selectOpenMarket`), else the first open market. No injection path (never echoed, never used in SQL). `getShopChrome` sends `Cache-Control: private, no-store` and `Vary: Cookie, Accept-Language`, so there is no shared-cache poisoning. The language cookie and `Accept-Language` win over the market cookie (`visitorLanguage() ?? ...`).
3. **`discardCart`** (`cart.functions.ts:58-62`): same-origin check, no DB, httpOnly cookie delete. A CSRF can only drop one's own cart (nuisance, SameSite=Lax + `isSameOrigin`). Cart re-creation stays bounded by the `cart:new:<ip>` hourly limit (`cart-core.server.ts:75`), so discard+create cannot be farmed. Old carts expire by TTL (orphans are not reachable without the token).
4. **Terms locale** `termsLocalesFor` (`market-language.ts:13-20`) builds the same list as SQL (`locales` if non-empty else `[default_locale]`) and returns one locale that is in that list whenever `default_locale` is in `locales`. Unit tests cover it. A valid checkout is not rejected by the mapping; SQL still re-validates version, kind, locale membership and "latest published" (`legal_version_invalid`).
5. **SSR/hydration**: `useSyncExternalStore` uses `readServerCountry = null`, so hydration matches the server (default market), then re-renders with the stored country. No mismatch error, only a flash (see L3).
6. i18n: `market.buyingIn/changeTitle/changeBody/changeConfirm/changeCancel` exist in pt, en, es (`shop-texts.ts`). Interface updated. No code comments in the new files.

## Findings

### Medium

**M1. Stale empty cart or cart still loading blocks the market change, then add-to-bag fails with `cart_market_mismatch`.**
`country-bar.tsx:33,38`: the discard is only offered when `hasItems`. A cart whose items were all removed (cart row + token cookie still exist, market A) is not discarded; the user picks market B, then `shop_cart_add` raises `cart_market_mismatch` (`mutateExisting` returns the error because it is not `missing`, so no new cart is created). The shopper is stuck until the cart TTL ends or they clear cookies. Same when `cart.data` is `undefined` (still loading/errored): `cart?.marketId !== next.id` is `true` but `hasItems` is `false`.
Fix: decide on `cart.data != null && cart.data.marketId !== next.id`; if it has items show the dialog, if empty call `discardCart` silently; if the cart query is pending/errored, disable the select or discard before selecting. Also have `addToCart` (client) treat `cart_market_mismatch` by offering the same dialog.

**M2. Server-side and prefetch paths still use `defaultOpenMarket`, not the selected market.**
`account-reorder.functions.ts:39` (`defaultMarket` used when no cart exists) adds reorder lines to the first open market even if the shopper selected another; they land in the wrong market and the UI (selected market) disagrees. Also `catalog-queries.ts:59,117,134` (prefetch; the known SSR risk, item 5). Impact of SSR prefetch: only wasted cache for non-default users plus a refetch on the client (no wrong price is shown, listing queries are keyed by `marketId`). The reorder path is a real functional bug, though safe for money (server prices the cart market).
Fix: pass the selected `marketId` (client sends it, server validates against `getShopMarkets`) into reorder; leave prefetch as documented.

**M3. Market selection is lost when localStorage is unavailable.**
`market-store.ts:14-26`: `readCountry` reads only localStorage; `writeStoredText` swallows errors. With storage blocked (private mode, some in-app browsers) the cookie is written but never read client-side, `listeners` fire, `readCountry` returns `null`, and the select snaps back to the default market. The shopper cannot buy in another country. Also the discard has already happened by then (cart dropped for nothing).
Fix: fall back to `document.cookie` in `readCountry`, or keep an in-memory value in the module.

**M4. Terms version can change after the shopper ticked the box.**
`checkout.tsx` now keys terms on `termsLocales` derived from the UI language. If a market has more than one legal locale (not today: D7 = pt-PT only) and the shopper switches language on the checkout page, `terms.id` changes while the `accepted` checkbox state remains (`checkout-form.tsx:150,180-182`). Consent would be recorded against a different-language version than the one ticked. Latent today, blocking the day a second legal locale is enabled.
Fix: reset `accepted` when `terms.id` changes (or key the form on `terms.id`), and show the terms language to the shopper.

### Low

- **L1. Exact locale matching** (`market-language.ts:16-17`): `wanted` is `en`, but a market with `["en-GB"]` never matches and silently falls back to the default legal language. Safe (never rejected), but the language shown can differ from the consent language without notice. Match by primary subtag via `languageFromLocale`, and add tests for `es`/`en-GB`.
- **L2. `default_locale` not in `locales`**: the fallback (`market-language.ts:18`) returns `defaultLocale` even when `locales` is non-empty and excludes it, which SQL rejects (`legal_version_invalid`). Confirm a DB check forces `default_locale in locales` (not verified); otherwise return `available[0]` or `[]`.
- **L3. First paint flash and double fetch** for returning non-default shoppers: SSR renders the default market, the client then switches (`use-open-listing.ts`, `use-shop-offer.ts`). CountryBar renders `null` until markets load (layout shift). Acceptable; note for polish.
- **L4. `getShopChrome` couples language to market** as a last fallback (`public.functions.ts:44-51,59`): a first-time visitor with an unsupported `Accept-Language` gets the market's `default_locale` language. It matches the doc's "first-visit hint" (section 6, `default_locale`), but costs one extra `getShopMarkets` call per chrome request in that case. OK; just confirm with the owner that language-from-market is wanted as a hint.
- **L5. UX of the dialog**: no pending state; `AlertDialogAction` can be clicked twice during `discardCart` (harmless, idempotent). Focus return and `role="alert"` are fine; the native `<select>` is inside a `<label>`, accessible. The `<p>` branch (single market) has `min-h-11`, the select relies on `shopControlClass` for the touch target (not verified).
- **L6. Duplicate literal** `"memoria-print-market"` in `market-store.ts:4` and `stored-keys.ts:8`; same pattern as language, but derive one from the other. The cookie has no `Secure` flag (non-sensitive, optional).
- **L7. Product route** (`product.$productId.tsx`): `?country=XX` still overrides the selected market; opening a link for another market and adding to bag hits `cart_market_mismatch` with no dialog (same as M1 fix).
- **L8. Tests**: only pure functions are covered. No test for the discard flow, `cart_market_mismatch` after discard, or terms locale with a multi-locale market. Propose to `test-designer`.

## Consistent with the doc / owner decisions

Market = destination only; language and currency are independent (language comes from the cookie/`$lang`, the market only supplies a fallback hint and the legal text language). pt-PT-only legal text (D7) is represented by `TERMS_LOCALE_BY_LANGUAGE = { pt: "pt-PT" }`. Nothing contradicts the document apart from the open points above.

## Recommended tests

Remove all items, switch market, add to bag (M1); switch with the cart query pending; reorder with a non-default selected market (M2); localStorage disabled (M3); multi-locale market, switch language after ticking (M4); tampered cookie (`XX`, `<script>`, 500 chars) on `getShopChrome`; two tabs switching markets.
