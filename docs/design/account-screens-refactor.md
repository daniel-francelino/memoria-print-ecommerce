# Refactor: store account screens (/conta)

Audience: developers and product owner. Status: proposta. Method: code reading + owner's production prints (1338-1380 px). Not verified in a browser (no dev server or storage-state provided). Paths relative to `src/`. B = broken (gates merge), P = preference.

Scope: `routes/(site)/_store/$lang/account/**` (URL `/pt/conta/...`) and `components/site/shop/account/*`. The 6-digit code screen (`code-step.tsx`, `code-slots.tsx`) is owned by the developer agent; here only consistency is stated (lucide icon in every button via `shopButtonContentClass` + `shopButtonIconClass`).

## Current state (evidence)

- Authenticated layout: `_auth/route.tsx:30` renders `<AccountNav/>` + `<Outlet/>` in `max-w-3xl`. Every `_auth` child gets the tabs, including `reset-password.tsx` (the `signUp=true` step), `settings/email`, `settings/delete`, `settings/sessions`, order detail.
- `AccountShell` (`account-shell.tsx`): `max-w-md` (Auth) or `max-w-3xl` (App), `mx-auto`, h1 `text-3xl` + lead. No card, no icon, no account header. On paper the Auth width should center; the print shows it left-aligned in the ~770 px column (hypothesis: deployed build differs, or the wrapper loses centering; check in browser).
- `AccountNav` (`account-nav.tsx:48-83`): 4 underlined text links (`shopMutedLinkClass`), active = bold; one `border-b`; scroll row with no cue at 360 px. Moradas lives under Definições (`settings-more-links.tsx:23`).
- Orders empty (`orders-list.tsx:22-37`), favorites empty (`favorites-list.tsx:128-143`), support empty (`support/support-list.tsx:66-75`): three copies of the same `h2 + p + CTA` left-aligned stack, no icon; `SupportLink` renders two inline links (`support-link.tsx:30-45`) under the CTA; `CustomOrdersSection` hint adds a loose `<p>` (`custom-orders-section.tsx:~58`).
- Settings (`settings.index.tsx:41-55`): 5 sections separated only by `border-t pt-6`, all `h2 text-2xl`. Language uses a native `<select class=shopControlClass>` and a full-width-on-mobile `siteButtonClass("md")` (`settings-language-form.tsx:66-80`) while the sign-in rows use `shopSecondaryButtonClass` with icons (`settings-sign-in-methods.tsx:131-148`) and "Change password" is an underlined link (`:119`). Newsletter saves on change (checkbox), language needs a button: two save models in one page. More-links (`settings-more-links.tsx`) is a stack of underlined links, erase is one of them (visually equal to harmless links).
- `PasswordForm` (`password-form.tsx:114-147`): hint `<p>` above the first field, outside the field; submit button already imports `ArrowRight`/`KeyRound`.
- Order detail (`order-detail.tsx:61-86`): back link, tracking, invoices, then a wrapped row (reorder, help, mailto), code note, cancel. Already reviewed in `customer-area-review-2.md` (R1/R2); not repeated here.
- `CheckoutGateBanner` (`checkout-gate-banner.tsx:19-33`): `rounded-md border bg-areia-clara`, 4 paragraphs, no icon, `role="status"`; sits above the form in sign-in and sign-up.
- Order row (`order-row.tsx`): borderless list with bottom rules, status as a small bordered tag. Fine but flat.
- Tokens available: `areia`, `areia-clara`, `areia-escura`, `tinta`, `tinta-suave`, `terracota(-escura)`, `azul`, `cacto`, `amarelo`, `argila`, `borda`; `--radius: 1rem`; shared `Card` (`rounded-xl border bg-card shadow`), `Select` (Radix, `h-11` on coarse pointers), `Avatar`, `Separator`, `Tabs`. No account screen uses them.

## Problems (ranked)

| # | Sev | Type | Problem and evidence |
|---|---|---|---|
| 1 | High | B | Account tabs appear in auth/step-up flows (`_auth/route.tsx:30`, `reset-password` with `signUp=true`): a user mid-sign-up can leave to Orders/Settings and skip setting a password, and the page reads as "logged-in dashboard". |
| 2 | High | B | Forms are not in a container: auth shells are bare text on the page background, leading to the "narrow form lost in a wide column" look (`account-shell.tsx:30`). |
| 3 | High | P | No account header: title + "Sessão iniciada como e-mail" only (`index.tsx:42`); no greeting/avatar, weak hierarchy; tabs are text links with one hairline, active state is only bold (acceptable for state-not-by-color, but weak). |
| 4 | High | P | Empty states are dry and triplicated (3 files above); no icon; CTA and help links not grouped; stray hint line. |
| 5 | Medium | P | Settings is one long page of equal-weight `h2`s and mixed controls (native select, wide button, link vs button, auto-save vs button-save). |
| 6 | Medium | B | Native select in the language form breaks the store look and iOS/Android styling; shared `Select` exists. Trigger styles must be checked against tokens (`border-input`, `shadow-sm`, `text-muted-foreground` are shadcn aliases: confirm they map to brand tokens). |
| 7 | Medium | P | Button widths inconsistent: full width on mobile vs auto vs link-style (`settings-*`, `orders-list.tsx:84`, `support-list.tsx:98`). No rule. |
| 8 | Medium | P | Nav at 360 px: 4 items, `gap-x-5`, `whitespace-nowrap`: about 330 px of text, so it likely overflows and has no scroll cue (see review 2 finding 9). |
| 9 | Low | P | Gate banner is plain text; should be a calm info card with an icon and the 4 lines compacted (heading + one list). |
| 10 | Low | P | Password hint is detached from the field and button has no helper state (min 10 chars shown only as text). |

## Visual language (shared by all screens)

- Page: `bg-areia` (existing). Content panels: **account card** = `rounded-2xl border border-borda bg-areia-clara p-5 sm:p-6` (no shadow, or `shadow-sm shadow-argila/40` warm, optional). Prefer a small wrapper over shared `Card` (its default `bg-card shadow` is not store-tuned); build it as `AccountCard` in `account/` only if used in 2+ places (it is).
- Type: h1 `font-display text-3xl sm:text-4xl`; card/section titles `font-display text-xl`; body DM Sans; helper text `text-sm text-tinta-suave`. No Caveat here.
- Buttons: primary = `siteButtonClass("md")` + `shopButtonContentClass` + lucide icon. Secondary = `shopSecondaryButtonClass` + icon. Tertiary/destructive-ish = `shopGhostButtonClass`. Rule: within one card actions are `w-full sm:w-auto`; in forms the primary is `w-full`; a row of 2 actions on desktop uses `sm:flex-row` with equal `min-w-40`. Quiet text links only for navigation, never for actions that change data.
- Icons (lucide, `aria-hidden`, `shopButtonIconClass`): Orders `Package`, Favorites `Heart`, Support `LifeBuoy`/`MessageCircle`, Settings `Settings`/`SlidersHorizontal`, Sign out `LogOut` (exists), Collection CTA `ArrowRight`, Password `KeyRound`, Email `Mail`, Language `Languages`, Newsletter `Newspaper`, Addresses `MapPin`, Data `Download`, Sessions `Monitor`, Erase `Trash2`.
- Focus/motion: keep `focus-visible:ring-2 ring-ring`; hover transitions only `motion-safe`.

## Target layout

### Authenticated app layout (`_auth/route.tsx`)
- Desktop (>= lg): two columns, `grid-cols-[14rem_1fr] gap-10`, max width `max-w-5xl`. Left sticky (`shopStickyTopClass`): **AccountHeader** (Avatar with initial of the e-mail on `bg-areia-escura text-tinta`, greeting "Olá" + e-mail truncated, `break-all`) above a vertical nav (icon + label, active = `bg-areia-escura font-semibold` + `aria-current`, 44 px rows). Sign out sits at the bottom of the sidebar.
- Mobile (< lg): header compact (avatar + greeting in one row), then horizontally scrollable pill tabs (`overflow-x-auto snap-x`, `min-h-11`, icon + label, edge fade using `bg-areia` mask only if no gradient rule is broken: a gradient mask is not a brand gradient, but to be safe use a trailing `ChevronRight` hint or peeking item instead). Active tab = filled `bg-tinta text-areia-clara` pill.
- Nav and header hidden when the route is a flow screen (see Decision D1): `reset-password` (when `signUp` or step-up), and optionally `settings/delete`, `settings/email` (these keep a "Voltar às definições" link).
- Implementation hint: a pathless layout split, `_auth` (gate only) and `_auth/_app` (header+nav) vs `_auth/_flow` (centered card), or a `useRouterState` check. Prefer the route split (cleaner, no flash). URL names unchanged.

### Auth/flow screens (sign-in, sign-up, forgot password, reset password, link, code step wrapper)
- `AccountShell` Auth variant becomes a centered card: page column `max-w-md mx-auto`, h1 + lead centered above (or inside) an `AccountCard`; optional brand icon in a 48 px `bg-areia-escura` circle (`KeyRound`, `Mail`, `UserRound`). Form fields full width inside the card; primary button full width with icon; secondary links grouped below in a centered row (`gap-x-4`, each 44 px).
- Reset/Set password: card with fields, the policy hint attached under the first field (`aria-describedby` already wired), live "10 ou mais caracteres" hint as a check row (`Check`/`Circle` icon plus text, state not by color); button "Continuar" with `ArrowRight`; "Saltar" (canSkip) as `shopGhostButtonClass`. No tabs, no avatar.
- Checkout gate banner: `AccountCard` variant `bg-areia` with `border-borda`, `ShoppingBag` icon, heading + lead; `bagKept` and `termsNote` as one smaller line below. Keep `role="status"`, the effect and legal links unchanged.
- 360 px: card padding `p-5`, buttons full width, no horizontal overflow, legal text wraps.

### Orders (`/conta`)
- Page header (inside content column): h1 "As suas encomendas" only; the e-mail moves to AccountHeader (the lead stays in the DOM for sr if the header is hidden).
- Rows become cards: `rounded-2xl border bg-areia-clara p-4`, number in `font-display`, date + items, status tag (keep text, add small `Circle`/icon), total right; whole card is the link (`min-h-11`), `ChevronRight` affordance on desktop. List `gap-3`.
- Empty: shared `EmptyState` (icon in a 56 px `bg-areia-escura` circle, `font-display text-xl` title, one muted line, primary CTA with `ArrowRight`, help as a ghost button "Fale connosco" with `LifeBuoy`; e-mail fallback goes under it as `text-sm` text). All centered inside an `AccountCard`, `py-10`. The custom-orders hint becomes part of the muted line or a second card, not a loose paragraph.
- Load more: `shopSecondaryButtonClass` centered. Loading/error: existing `ShopLoading`/`ShopError`, wrapped in the card.

### Favorites and Support list
- Favorites: same `EmptyState` (`Heart`, CTA to collection). Filled: grid of cards `grid-cols-1 sm:grid-cols-2`, thumbnail + name + price; actions as a row: "Adicionar à sacola" (primary small, icon `ShoppingBag`) and "Retirar" (ghost, `X`/`Trash2`), distinct weight (review 2 finding 15). The always-on `unavailableNote` stays but is shown as muted footer.
- Support list: header row with h1 + primary "Novo pedido" (`Plus`) top-right (full width under h1 at 360); tickets as cards with subject, number, status tag, date; empty = `EmptyState` (`LifeBuoy`, CTA "Novo pedido").
- Support new / thread: form in `AccountCard`, fields via `CheckoutField`, submit full width with `Send`; keep existing a11y wiring.

### Settings
- Replace the stack of `border-t` sections with one `AccountCard` per topic, in this order: Formas de entrar, Idioma, Novidades por e-mail, Os seus dados, Segurança, then "Terminar sessão" (mobile only if sidebar has it).
- Formas de entrar: rows with leading icon (`Mail`, `KeyRound`, Google mark already in `google-button.tsx`), name + state, trailing action as a **uniform secondary button** `sm:w-40` (change/set password, link/unlink Google). Code row has no action (state text "Ativo" with `Check`).
- Idioma: shared `Select` (trigger styled with `shopControlClass`-like tokens; verify `border-input`/`ring` map to brand), label above, helper text; the Save button `w-full sm:w-auto` right-aligned in the card footer, disabled until value differs from saved (proposal; behavior of the call unchanged). Alternative if the shared trigger does not match the tokens: keep native `<select>` but style with `appearance-none` + `ChevronDown` icon (D4).
- Newsletter: a `Switch` row (shared `switch`) or the checkbox with a 44 px hit area; keep immediate-save semantics and the live status; text note below. Note: switching control type changes semantics for screen readers (switch role); keep `aria-describedby` (D5).
- Dados: two rows (export, request) with icon + one-line text + secondary button; **Apagar conta** isolated at the bottom in its own card with `Trash2` and `shopGhostButtonClass` in `text-terracota-escura` (not red/black), after a `Separator`; stays a link to `settings/delete` (confirmation flow unchanged).
- Segurança: e-mail row (current e-mail shown, "Alterar" button), sessions row, support row. Moradas gets its own row at the top of the card with `MapPin`.
- 360 px: all cards one column, trailing buttons drop below the row text, full width.

### Order detail, addresses, email change, sessions, erase
- Same two-column layout (back link as `ChevronLeft` ghost link above h1). Order detail: tracking + invoices in `AccountCard`s; action row follows review 2 R2 (reorder + help together, cancel quiet and last). Addresses: list of cards with `MapPin`, edit/remove as secondary/ghost buttons, form in a card. Email, sessions and erase are flow screens: centered `max-w-md` card (D1), "Voltar às definições" link.

## Components

Reuse: `Avatar`, `Select`, `Switch`, `Separator`, `Label`, `CheckoutField`, `PasswordField`, `AccountMessage`, `AlertDialog`, `ShopLoading/ShopError`, existing `shop-styles.ts` classes.
Create (all in `components/site/shop/account/`, each used in 3+ places):
1. `AccountCard` (padding/radius/border, optional title+icon, footer slot).
2. `AccountHeader` (avatar + greeting + e-mail).
3. `AccountEmptyState` (icon, title, body, primary CTA, optional secondary).
4. `AccountSettingRow` (icon, label, state, action slot) used by sign-in methods, data, security.
Changes: `AccountShell` (variants: `Page` with card-less content, `Flow` = centered card), `AccountNav` (vertical/tabs variants), new tokens in `shop-styles.ts`: `shopAccountCardClass`, `shopActionButtonClass` (fixed min width). All texts via `shop-texts.ts` in pt-PT/en/es (new keys: greeting, nav aria, "Ativo", select helper); wording stays brand tone, no "compre/promoção".

## States

Loading: skeleton inside the card (existing `shopSkeletonClass`, `motion-reduce:animate-none`). Error: `AccountMessage`/`ShopError` with retry inside card. Empty: `AccountEmptyState`. Busy buttons: `aria-busy` + busy label, icon swapped for nothing (no spinner needed). Success messages: keep live regions mounted. Focus: h1 focus on route change (existing `AccountShell`) stays.

## Preserved behavior

All server functions (`listAccountOrders`, `getAccountOrder`, `updateAccountPreferences`, `setAccountPassword`, `setAccountNewsletter`, `removeCredential`, `startGoogleAuth`, `signOutAccount`, `noteCheckoutGate`), routes and URLs, `_auth` redirect to sign-in, step-up redirects, session-expiry handling, cancel/reorder rules, checkout gate flag, `returnTo` handling, the account-required checkout. Permissions: store area has no `Action.*` gates; nothing exposed newly. The sign-in code screen is out of scope.

## Steps (PR-sized)

| # | Step | Files | Risk | Acceptance |
|---|---|---|---|---|
| S1 | Primitives: `AccountCard`, `AccountEmptyState`, `AccountSettingRow`, style tokens, texts | `account/*`, `shop-styles.ts`, `shop-texts.ts` | Low | Typecheck/lint pass; nothing wired yet or only storybook-free usage; no new colors. |
| S2 | Flow vs app layout split; hide tabs in flow screens (D1) | `_auth/route.tsx`, route files for reset-password, email, delete, sessions | Medium (routing) | `reset-password?signUp=true` shows no tabs; all URLs unchanged; unauthenticated redirect unchanged. |
| S3 | `AccountShell` Flow card + auth screens (sign-in, sign-up, forgot, link, reset, gate banner), icons on buttons | `account-shell.tsx`, `sign-in-chooser.tsx`, `password-*.tsx`, `forgot-password-form.tsx`, `checkout-gate-banner.tsx` | Low | Centered card at 1366 and 360, button icons present, hint attached to field, focus order unchanged. |
| S4 | `AccountHeader` + sidebar/tabs nav | `account-nav.tsx`, new header, `_auth/route.tsx` | Medium | Sidebar at lg, scrollable tabs below, `aria-current`, 44 px targets, no overflow at 360, sign out reachable. |
| S5 | Empty states + order/support/favorites cards | `orders-list.tsx`, `order-row.tsx`, `favorites-list.tsx`, `support/support-list.tsx`, `custom-orders-section.tsx`, `support-link.tsx` | Low | One `AccountEmptyState` used in all 3; list rows are whole-card links; existing live regions and focus management preserved. |
| S6 | Settings restructure (cards, setting rows, Select, uniform buttons, erase isolation) | `settings-*.tsx`, `settings.index.tsx`, `account-sign-out.tsx` | Medium | Same actions reachable; keyboard + screen reader labels intact; select usable on touch; buttons same width per card. |
| S7 | Order detail, addresses, email, sessions, erase polish | `order-detail.tsx`, `addresses-list.tsx`, `email-change-form.tsx`, `sessions-panel.tsx`, `erase-account-panel.tsx` | Low | Cards + back link; merges with review 2 R1/R2 if still pending. |

## Verification

`design-review` at 360, 768, 1366 for: signed-out sign-in/sign-up/forgot, sign-up password step (no tabs), orders empty and with data, favorites empty, support empty and new, settings (all cards), order detail, addresses; check focus ring, 44 px targets, reduced motion, long e-mail wrap, pt/en/es string length, Google button. Static: `npm run typecheck`, `npm run lint`, `npm run format:check`; existing vitest unaffected (no build run). Not verified by me: any rendering, the left-aligned auth form in the print, `Select` token mapping.

## Open questions

- D1: which screens count as "flow" (no tabs)? Proposal: reset-password (always), settings/email, settings/delete, settings/sessions keep header but with back link. Confirm.
- D2: Moradas in the nav (5th item) or under Definições as today (review 2 Q1)?
- D3: Avatar: initial of e-mail (no name stored?) and greeting wording "Olá" without name; confirm tone and whether a display name exists.
- D4: Shared `Select` (Radix) vs styled native select; Radix improves look but adds a popover on mobile.
- D5: Newsletter as `Switch` vs checkbox (accessibility/legal wording of consent; consent must stay an explicit action).
- D6: Language save button: keep explicit Save, or auto-save like newsletter.
- D7: Warm shadow on cards or flat border only.
- D8: Favorites "Retirar" with icon only on mobile is not allowed (needs text); confirm text stays.

Extended on request by the owner feedback (header account menu, compact nav, width, motion, settings): see `docs/espacos/account-redesign-implementation.md` section 7, which takes priority where they differ.
