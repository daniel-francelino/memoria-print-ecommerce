# Review: signed-in customer area and new admin screens

Audience: developers and product owner. Status: proposta. Method: code reading only (no signed-in browser session). Everything marked "likely" needs a 360 px check by `design-review`. Paths are relative to `src/`.

## What already works (keep)

`AccountMessage` keeps its live region mounted (`components/site/shop/account-message.tsx`), `AccountShell` moves focus to the `h1`, targets are `min-h-11`, busy guards exist on every submit, destructive actions use confirm dialogs, labels are on every control, status uses icon plus text, and no copy promises a response time (`shop-texts.ts` support block). Admin gates are consistent: `Support.View` (route + sidebar + overview), `Support.Reply` (reply, notes, assign), `Support.Close` (close/reopen), `Newsletter.View/Export`.

## Findings (ranked)

Type: B = broken (gates merge), P = preference.

| # | Sev | Type | Finding and evidence | Guideline |
|---|---|---|---|---|
| 1 | High | B | Admin sidebar: sub-item badge hardcodes the screen-reader text `por analisar:` for every badge (`components/shared/admin/app-sidebar.tsx:158`), ignoring `BADGE_LABELS` (`:46`). Support and Requests badges are announced as "N por analisar". | a11y: accurate names |
| 2 | High | B | Admin close dialog says the customer can no longer reply unless reopened (`components/site/support/support-texts.ts` `CloseDescription`). The customer UI says a reply within 30 days reopens it (`shop-texts.ts` `closedReopen`, `closeBody`). Staff are misinformed. | copy accuracy |
| 3 | High (likely) | B | Overflow at 360 px: the shell `h1` has no wrap rule (`account-shell.tsx:32-38`) yet renders the ticket subject (up to 120 chars, `support-thread.tsx:90`); the orders lead prints the e-mail without `break-all` (`routes/(site)/_store/account/_auth/index.tsx:35`, `account-shell.tsx:39`). The list row and settings already use `break-words`/`break-all`, so the pattern exists. | responsive 360 px |
| 4 | Medium | P+B | Settings has no clear "Os seus dados" area. Under one h2 "Conta e segurança" (`settings-more-links.tsx:30`) sit addresses, e-mail, sessions, erase, support, the export panel (h3) and a data-request block (h3). Erase appears twice (`:25` and `:58`), addresses duplicates the main nav, and the body text says "acima", which breaks if order changes. Export is three levels deep. | information hierarchy |
| 5 | Medium | P | Account nav has 6 items (`account-nav.tsx:60-89`). Estimated width is about 480 px against about 312 px available, so at 360 px it wraps to two ragged rows (about 100 px) before the h1, with "Sair" sitting beside the section links. | mobile nav density |
| 6 | Medium | B | Favorites page cannot remove a favorite (`favorites-list.tsx:115-166`); the `remove` text exists but is only used by the heart. Each item has two links with the same name (image `aria-label` plus title link) and repeated "Adicionar à sacola" buttons with no item name. | a11y names; task completion |
| 7 | Medium | B | Orders home when the user has custom orders but no regular orders shows "Ainda não tem pedidos" plus the custom list (`orders-list.tsx:42-53` with `custom-orders-section.tsx:54-59`). Custom section renders `null` while loading, so the list shifts when it arrives (`:54`), and its error has no retry (`:55`). | states; layout shift |
| 8 | Medium | B | In-app links use `<a href>` (full reload): `settings-more-links.tsx:37,58`, `addresses-list.tsx:226`, `support-new-form.tsx:288,291`, `account-state.tsx:67`, `order-detail.tsx:62`. On `/account/support/new` the export/erase links drop a half-written request. | no data loss |
| 9 | Medium | P | Terminology: "pedido" means order, support request and custom order; nav says "Suporte", button says "Fale connosco", page says "pedidos de apoio"; "Apagar conta" vs "Eliminar a minha conta". "sacola" is the Brazilian word in a pt-PT store (`shop-texts.ts` pt block). | copy consistency |
| 10 | Medium | P | Order list: a reorder button on every row (`order-row.tsx:30`) doubles tap targets and makes 10 rows 20 controls at 360 px; price note only shows on detail. `aria-label` stays "Pedir de novo o pedido X" while visible text becomes "A adicionar…" (`reorder-button.tsx:68,72`). | density; label-in-name |
| 11 | Medium | B | Checkout saved-address select (`checkout-form.tsx:238-255`): addresses of another country are filtered silently (`checkout-prefill.ts:50`); picking one overwrites typed fields with no announcement; the select flips to "Escrever outra morada" silently after an edit. | feedback, a11y |
| 12 | Medium | B | Admin newsletter table prints the raw `source` code (`routes/admin/.../newsletter.tsx:467`; values `home_newsletter`, `account` in `lib/site/newsletter/newsletter-types.ts:18`). The "Exportar CSV" button does not say it exports the active filters (`:535-571`). | clarity |
| 13 | Medium | P | Admin thread on mobile: status, assign, close and history come after reply and notes (`routes/admin/.../support/$number.tsx:354-365`). Staff must scroll past two forms to close or take a ticket. | task order |
| 14 | Low | P | Admin inbox: only `#number` is a link (`support/index.tsx:58`); subject is not. Search text state does not resync with `q` on back/forward (`:100`). "Prioridade" ordering is not explained. | targets |
| 15 | Low | P | Admin reply and note give feedback by toast only; submit is disabled with no reason when empty (`support-reply-form.tsx:156`, `support-notes-panel.tsx:93`); close is styled destructive though reversible (`support-ticket-panel.tsx:154`). | feedback |
| 16 | Low | P | Support new form: order number is free text and `orderHint` is not linked with `aria-describedby` (`support-new-form.tsx:297-311`). Reply mailto subject is generic, not the ticket number (`support-reply-form.tsx:140`). | forms |
| 17 | Low | P | Customer thread renders each author group as an `h2` (`support/support-messages.tsx:32`), creating many headings; the message list is not announced on new content (notice is). | headings |
| 18 | Low | P | Language form: button has no busy text (`settings-language-form.tsx:75`). Newsletter and admin page strings are inline constants in the route (`newsletter.tsx:423-428`) instead of a texts module. | consistency |

## Information hierarchy of the account home

`/account` is only the order list, so the home does not tell the user where favorites, addresses, support, settings and data export live; discovery relies on the 6-link nav. Export and erase are reachable only via Definições, deep in one long page. Suggested model: nav = Pedidos, Favoritos, Moradas, Suporte, Definições (Sair moves to the end of Definições plus a compact header action); Definições = Formas de entrar, Idioma, Newsletter, Os seus dados (export, request, erase), Segurança (e-mail, sessions).

## Slices (ordered by risk, each independently shippable)

| Slice | Files | Acceptance criteria | Risk |
|---|---|---|---|
| S1 Admin a11y and copy (findings 1, 2) | `components/shared/admin/app-sidebar.tsx`, `components/site/support/support-texts.ts` | Sub-item badge reuses `ItemBadge`/`BADGE_LABELS`; SR reads "N abertos"; close text states the 30-day customer reopen rule, matching the customer UI. | Low |
| S2 Overflow guards (3) | `account-shell.tsx`, `_auth/index.tsx` | Long subject and e-mail wrap at 360 px with no horizontal scroll; no visual change otherwise. | Low |
| S3 Links (8) | files listed in finding 8 | In-app links use `Link`; support form keeps its text when links are used; no full reload. | Low |
| S4 Settings regroup (4) | `settings-more-links.tsx`, `settings-newsletter.tsx` order, `shop-texts.ts` (`more`, `dataRequest`) | Own h2 "Os seus dados" holding export, request, erase once; erase appears once; no "acima" wording; headings keep h2/h3 order. | Low-Medium (copy in 4 languages) |
| S5 Orders home states (7, 10) | `orders-list.tsx`, `custom-orders-section.tsx`, `order-row.tsx`, `reorder-button.tsx` | Empty message only when both lists are empty; custom skeleton reserves space; retry on custom error; reorder label follows visible text. Moving reorder off rows is a product choice (Q4). | Medium |
| S6 Favorites (6) | `favorites-list.tsx` | Remove button per item (existing favorite toggle server fn, no new API); one link per item name; add-to-bag buttons named per item; live message on removal. | Medium |
| S7 Nav (5) | `account-nav.tsx`, `settings-*` | At 360 px nav is at most one row or an intentional scroll row; current page has `aria-current` plus non-color cue; Sair reachable and not adjacent to links. Depends on Q1. | Medium |
| S8 Checkout select (11) | `checkout-form.tsx`, `checkout-prefill.ts`, `shop-texts.ts` | After pick, a `role="status"` line says the address was filled; a hint appears when saved addresses exist only for another country. Checkout pricing/API untouched (critical zone: independent review). | Medium |
| S9 Admin newsletter (12, 18) | `newsletter.tsx`, `newsletter-admin-types.ts`, new texts constants | Source shown as label (Página inicial, Conta); export button or helper states "filtros atuais"; strings moved to constants. Same gates. | Low |
| S10 Admin thread and inbox (13, 14, 15) | `support/$number.tsx`, `support/index.tsx`, `support-ticket-panel.tsx` | Below `lg`, a compact status/assign/close block precedes the forms; subject cell is a link; reopen/close keep their gates; close not destructive-styled. | Low-Medium |
| S11 Support form polish (16, 17) | `support-new-form.tsx`, `support-reply-form.tsx`, `support/support-messages.tsx` | `aria-describedby` on order field; ticket number in mailto subject; author label no longer an `h2`. | Low |
| S12 Terminology pass (9) | `shop-texts.ts` (pt, then en/es) | One agreed term per concept applied across nav, headings, buttons. Needs owner decision first. | Low (copy only) |

## Verification

`design-review` at 360, 768, 1280 px signed in: account nav wrap, long subject/e-mail rows, favorites page with 6+ items, settings page, support new/thread, checkout select; admin sidebar with a screen reader or accessibility tree for the badge name. Run `npm run typecheck`, `npm run lint`, `npm run check:consistency` for any text-key change (four languages); `templates.test.ts`/`support-purge.test.ts` are unaffected.

## Open questions

1. Nav model: is Moradas a main nav item or a Definições item? Is Sair kept in the nav?
2. Terminology: single word for order ("encomenda" vs "pedido") and for support ("Suporte" vs "Apoio" vs "Fale connosco")?
3. pt-PT: keep "sacola" or change to "saco"/"cesto" (store copy is pt-PT)?
4. Reorder on every list row, or only on order detail?
5. Favorites: allow removal on the page? Show unavailable favorites so they can be removed?
6. Should the account home show a short overview (counts, quick links) or stay as the order list?
7. Support order field: free text or a picker of the customer's orders?
8. Admin: should assign and internal notes have their own action instead of `Support.Reply`, and reopen instead of `Support.Close`?
9. Should the newsletter export be limited to current filters, or always offer "todos"?
10. Checkout: offer "save this address" for signed-in customers (needs checkout-critical review)?
