# Customer area P2 reorder (CAP-7): independent review

Scope: uncommitted `supabase/migrations/20270202001100_customer_reorder.sql`, `account-reorder{,.functions,-types}.ts`, `reorder-button.tsx`, compared with `cart.functions.ts`, `shop_cart_add`, `shop_catalog_gate`, `customer_order_get`. Read-only; nothing executed (no DB, no browser).

**Verdict: BLOCKED by 1 finding (B1).** The SQL and the trust model are sound.

## Blocking

**B1. Nested `addToCart` loses the cart cookie: lines vanish or several carts are created.**
Evidence: `account-reorder.functions.ts:37-40` calls `addToCart` once per line inside one request. `cart.functions.ts:120` reads the token with `readCartToken()` = `getCookie` (`cart-cookie.ts:33-36`), which reads the incoming request cookie. `writeCartToken` (`cart-cookie.ts:38-48`, called at `cart.functions.ts:127,129`) only sets the response cookie; the request cookie is unchanged.
Effect when the visitor has no cart (the common case when reordering from the account): line 1 creates cart A and sets the cookie. Line 2 still sees no request cookie, so it creates cart B (`cart.functions.ts:125`), and so on. The browser keeps the last Set-Cookie, so the final cart holds only the last line. The UI still reports "N added". Each extra cart also burns `CREATE_PER_IP` (10/h, `cart.functions.ts:34,89`), so a 10+ line order or a few reorders trip the limit, which then shows as a generic line failure. Expired-cart path has the same shape (`clearCartToken` then create per line).
With an existing valid cart the nesting works (token read each time, same token re-written).
Fix options (developer): (a) preferred: a single SQL function or one server path that adds all lines to one cart token in one go (token resolved once, create once, add N lines); (b) minimum: in the reorder handler, resolve/create the cart once (first line), then pass the token explicitly to later adds, or stop on the first line that changes the cart state and re-read via a helper that accepts a token instead of the cookie. Add a test with a cookie-less request and 2+ lines asserting one cart and all lines present.
Note: `account-reorder.test.ts` mocks `addLine`, so it cannot catch this.

## Non-blocking (ranked)

**M1. Failure bucketing by message equality is fragile but safe by default.** `account-reorder.ts:39-40` compares the rendered text to `dbErrorMessage(code, "")` (`errors.ts:642-645`). Pt-PT copy edits to `item_unavailable` (errors.ts:390), `market_not_open` (314), `store_paused` (579) or the cart limit texts silently move lines to `Failed`; no wrong-bucket risk found because the three texts are distinct, and unknown text falls to `Failed` (generic wording). `cart.functions.ts` returns `fail(...)` text only, not the code. Prefer exposing the code (`dbErrorCode` is too coarse; return the matched key) or add a unit test that pins each code to its bucket using the real `dbErrorMessage`. `cart_too_many_lines` is covered by LIMIT_CODES; `cart_market_mismatch` (errors.ts:605) and rate-limit text "Muitas tentativas" fall to `Failed`, acceptable.

**M2. Double click / repeat adds quantities twice by design.** `shop_cart_add` (`20270104000100_shop_cart.sql:140-141`) increments an existing line; the per-item cap guard (`shop_tables.sql:213`) then yields "limit" on excess. UI guard exists (`reorder-button.tsx:35,39-40,64`), but `busy` is a state read in a closure: two clicks in the same frame can both pass. Use a `useRef` flag. Order row and order detail each have their own button instance, so cross-instance double add is possible; acceptable (user intent: more copies) provided the result text says what was added. Server-side idempotency is not needed.

**M3. Whole line rejected instead of clamped.** An order line above the current per-item cap (default 10) reports "limit" and adds nothing for that line. Acceptable; confirm copy says so.

**M4. Rate limiting.** 30/h per IP on the reorder (`account-reorder.ts:22`) is applied before the lines, but each line also consumes `WRITE_PER_IP` 60/min and `WRITE_PER_CART` 30/min (`cart.functions.ts:32-33`). Max 20 lines per cart fits. Rate-limit failures on lines are reported as generic `failed`, a partial result is shown (`account-reorder.ts:104-122`), which is correct. The reorder's own limit is IP-only (no account key): fine for now.

**M5. Market choice is correct but `getCart` failure is silent.** `account-reorder.ts:99-102`: cart market, else order market if open, else default open, else closed. If `getCart` fails (rate limit or error, swallowed by `safely`) while a cart in another market exists, `addToCart` returns `cart_market_mismatch` per line, shown as generic failure. Also when no market is open, all-closed returns MarketClosed (`:115-117`), good; a mixed outcome keeps per-line `closed`.

## Verified OK

1. Ownership (`...reorder.sql:24-36`): same session-hash resolve, same `lower(c.customer_email) = email_norm`, same `none`/`not_found` answers and 1-40 char ref check as `customer_order_get` (`20270202000500...sql:77-103`). Join to `shop_checkouts` excludes ERP-created orders; foreign and unknown both return `not_found`. Lines: `quantity - quantity_cancelled`, only `quantity > quantity_cancelled`, `offer = 'authorial'` (custom dropped; column is constrained to authorial/custom). `variant_id` is NOT NULL, so no null into the strict zod schema. Revokes from public/anon/authenticated and grant to service_role only (`:59-60`); `set search_path = public, pg_temp`, `stable security definer`, no write. Minor: an order with several checkouts could match via `limit 1` without order by (checkout uniqueness per order is enforced by `shop_checkouts_order_uniq`, so fine).
2. No client trust: input is only the order number (`reorderAccountOrderSchema`); price, availability, caps, market gate are recomputed in `shop_cart_add` (`:127-139`). The only write path is the existing `addToCart`; nothing touches checkout/payment. The market id comes from the cart or the server-read order, never the browser.
3. Unavailable/inactive variant: `shop_cart_add` raises `item_unavailable` (`:136`) which maps to a neutral "unavailable" line; variant name comes from the order's own snapshot, no catalog leak.
4. Origin and IP checks are enforced both by the reorder handler (`account-reorder.functions.ts:43-47`) and again in each `addToCart`.

## Verify in a browser (after B1 fix)

- No cart cookie, order with 3 lines: one cart, 3 lines, one `mp_cart` cookie; bag badge updates (`pulseBag`).
- Existing cart in the same market: quantities add up; existing cart in another market: clear message.
- Order with an inactive variant, a line over the per-item cap, a paused store, a closed market: per-line texts and the all-closed message.
- Foreign or ERP/custom order number via URL: "Pedido não encontrado", no lines revealed.
- Fast double click and click on row plus detail: result matches expectation, no duplicate error toast.
- Expired customer session: failed message, not a silent success.
- Cart creation limit (10/h) not exhausted by one reorder.

## Re-review of B1 fix

**Verdict: CLEAR (B1 resolved, no blocking findings).** Ran `vitest` on `account-reorder-cart.test.ts` and `account-reorder.test.ts`: 22 passed. Not run: typecheck, lint, browser.

1. Normal flow unchanged. `mutate` builds `{ token: readCartToken() }` per call, so `addToCart`, `setCartQuantity`, `removeCartItem` and `clearCart` read the cookie once per request, as before. `mutateExisting`, the expired-cart handling (`clearCartToken` on `missing`, then create only when `createInMarket`), `allowed` keys and limits, and `toPublic` are untouched. The only ordering change is that the cookie is read before the origin and IP checks, which has no side effect. `getCart` is untouched. `addToCart` now goes through `addMutation` with identical args.
2. Cookie-less request with N lines: line 1 creates the cart and sets `session.token`. Later lines go through `mutateExisting` with the same token, so exactly one create happens and every cookie write carries the same token. Covered by the new test.
3. Other cases.
   - Existing cart in another market: `cartMarket()` returns that market and the reorder uses it, so lines are added there.
   - Cart expired mid-request: `mutateExisting` returns `missing`, then `session.token = null` and a new cart is created once. Later lines reuse it.
   - Closed market: a failed `createCart` leaves `session.token` null, so each later line retries the create. That is bounded by `CREATE_PER_IP` and gives a per-line `closed` or `failed` result. Non-blocking: a closed market after `pickReorderMarket` chose an open one is rare, and a mixed result is still reported correctly.
   - `getCart` clears the cookie but the session token was read earlier. The first add sees `missing`, clears again and creates. That is correct.
4. Security: `createCartLineAdder` is a plain export, not a server function, so it cannot be called from the client. Each line still runs `isSameOrigin`, the IP hash, `cart:ip` (60/min), `cart:tok` (30/min) and `cart:new` (10/h). The market, variant and quantity come from the server-read order. Only the order number comes from the client.
5. Tests. The cookie mock is static (`getCookie` returns the original cookie for the whole request), which reproduces the B1 mechanism. With per-call cookie reads the old code would create 3 carts and fail the `createsOf()` length assertion. The mock boundary is right: `serviceRpc`, cookies and request headers are mocked, while real `cart-cookie` and `cart.functions` run. The second test covers the existing-cookie path. Gaps, non-blocking: no test for an expired mid-request cart (the `session.token = null` branch) or for a market mismatch. Add them when convenient.
