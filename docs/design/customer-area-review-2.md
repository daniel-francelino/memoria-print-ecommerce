# Review 2: customer area and related admin screens

Audience: developers and product owner. Status: proposta. Method: code reading only (no signed-in browser). "Likely" = needs a 360 px check by `design-review`. Paths relative to `src/`. B = broken (gates merge), P = preference.

## Round 1 fixes: verified in code

| Fix | Result |
|---|---|
| Nav of 5 items, scroll row, `aria-current` | Applied (`components/site/shop/account/account-nav.tsx:14,32,9`). Gap: no visual cue that the row scrolls (finding 9). |
| "Sair" at end of Definições | Applied (`routes/(site)/_store/account/_auth/settings.index.tsx:50`). |
| "Os seus dados" section | Applied (`settings-more-links.tsx:18-41`); erase appears once; no "acima". |
| Favorites remove button | Applied with live message, focus moves to neighbour or empty heading (`favorites-list.tsx:94-113,208-217`). |
| Orders empty state | Applied (`orders-list.tsx:19-37`). |
| Checkout saved-address announcements | Applied: always-mounted `role="status"` (`checkout-form.tsx:253`), `filled`/`reverted`/`otherCountry` texts. |
| Admin badge labels | Applied (`components/shared/admin/app-sidebar.tsx:46-48,159`). Low: sr text ends in a colon ("3 abertos:"). |
| Admin thread quick actions | Applied (`support-ticket-panel.tsx:211-221`, `lg:hidden`, same gates `Support.Reply`/`Support.Close`). |
| Newsletter admin source labels | Applied (`routes/admin/_app/(cms)/site/newsletter.tsx:103`). Export-filter wording not re-checked. |
| S2/S3/S11 (wrap, `Link`, `aria-describedby`, `h2` author) | Applied (`account-shell.tsx` WRAP_CLASS, `support-new-form.tsx:288-315`, `support-messages.tsx`). |

## Findings (ranked)

| # | Sev | Type | Finding and evidence |
|---|---|---|---|
| 1 | High | B | Cancel result states are styled wrong: only `Cancelled` is Info; `Verifying` ("a confirmar") and `NotEligible` use the error style and `role="alert"` (`order-cancel.tsx:85-93`). A pending refund is not a customer error. |
| 2 | High | B | Pending-refund state is lost on reload: the message lives in local `kind` state only; once `eligible` is false the component renders `null` (`order-cancel.tsx:29,61-62`). The customer sees no "a confirmar" and may retry or write to support. Needs a server-reported state (separate item, touches the critical refund zone). |
| 3 | High | B | Focus is lost after confirming: dialog closes, trigger unmounts when `eligible` flips (`order-cancel.tsx:66,46`), focus goes to `body`. The result `AccountMessage` is also mounted fresh with text, which screen readers often skip. Keep a live region mounted and move focus to the message (`focusRef` exists). |
| 4 | High | P | Order detail has no action hierarchy: reorder, cancel and help are all `shopSecondaryButtonClass`, stacked (`order-detail.tsx:61-77`). Cancel sits between reorder and the code note, close to the most-used action. Cancel must be the quietest and farthest control. |
| 5 | Medium | B | `NotEligible` copy says "Fale connosco" but offers no link (`shop-texts.ts` pt `cancellation.notEligible`, `order-cancel.tsx:85`). Dead end; add the existing help link. |
| 6 | Medium | B | ERP switches (`components/erp/shop/customer-switches-card.tsx`): a version conflict only toasts the error; `after` (refetch) runs on success only (`:62-65`), so the stale `version` stays and every retry fails. Card returns `null` silently on load error (`:46`). |
| 7 | Medium | B | Switches: warning text not tied to the switch (`aria-describedby` missing, `:73-81`); disabled without `Shop.Manage` gives no reason (`:76`); internal code "DI-31" shown in UI text (`:22`). Turning ON a customer-facing refund capability applies instantly with no confirm. |
| 8 | Medium | B | Home newsletter consent has no privacy link (`components/site/home/newsletter-section.tsx:~225`), while the account and sign-up consent shows it (`newsletter-consent-field.tsx:41`). Inconsistent legal disclosure; needs owner/legal check (Q5). |
| 9 | Medium | P | Nav still overflows at 360 px: five items about 405 px against about 312 px, with no fade/peek cue, so "Definições" can look absent. Recommend 4 items (Q1 below). |
| 10 | Medium | B | `NewsletterConsentField` checkbox has no 44 px hit area (`newsletter-consent-field.tsx:30-45`); checkout uses `TERMS_HIT_AREA`. Legal link inside the label opens in the same tab: on sign-up it can drop the in-progress flow (`legal-link.tsx`, `sign-in-chooser.tsx:91`). Use new tab with an sr "(abre noutro separador)" or keep as is if the flow state is persisted (it is stored by e-mail: verify). |
| 11 | Medium | P | Funnel (`shop-funnel-panel.tsx`): "Visualizações" is always 0 and its rate is always "—" (note admits it, `:33`); the `(!)` mark has no text of its own (`:52`), only the paragraph above explains it; 9 columns on mobile rely on table scroll. Order panel mixes "Pagos (contados)" and "Pedidos pagos" (`order-ops-panels.tsx` diff): similar names, different populations. |
| 12 | Medium | P | Invoices (`order-invoices.tsx`): good (heading, per-item `aria-label`, error live region, no tax words). Gaps: `window.location.assign` replaces the page (no new tab, back loses state); one shared error line, not per item; list shows `null` while loading (layout shift below). |
| 13 | Low | P | Token pages: newsletter unsubscribe runs on load with no click (`newsletter-token-page.tsx:49-51`; mail scanners can trigger it), waitlist "forget" asks for a click (`waitlist-token-page.tsx:62-66`). Inconsistent; done state has no "changed your mind" path. Links use `<a href>` (full reload, `:100`). "link" (newsletter) vs "ligação" (waitlist) in pt-PT. |
| 14 | Low | P | Admin assign select: current assignee is text above (good, `support-ticket-panel.tsx:107-111`) but the select is disabled while busy/loading without a reason; load failure is `text-xs` with no retry (`:135`). Takeover confirm only when assigning to self; assigning over someone else's ticket does not confirm (decide in Q6). |
| 15 | Low | P | Favorites: "Retirar" and "Adicionar à sacola" share the same weight; `unavailableNote` always shows (`favorites-list.tsx:146`). Sign-out has no busy text (`account-sign-out.tsx:60`). |

Not broken: customer ticket form/list/thread (re-checked links, `aria-describedby`, headings, wrap); checkout select; `AccountMessage` pattern; admin gates (funnel `Shop.View`, switches `Shop.Manage`, assign `Support.Reply`, close `Support.Close`) match the UI. Not reviewed in depth: waitlist form (`waitlist-form.tsx`), newsletter admin export wording.

## Information architecture

- **Moradas:** recommend moving it under Definições (PO Q11). Reasons: it is low-frequency, nav drops to 4 items (Pedidos, Favoritos, Apoio, Definições) which fits 360 px with no scroll; checkout and order detail already link to it. Keep the route `/account/addresses`; add a "Moradas" row at the top of Definições and a back link to Definições on the page. If the owner wants it in the nav, add a scroll cue (fade mask) instead.
- **Order detail order of blocks:** back link, tracking, "Documentos", then one action row: Pedir de novo (secondary) and Ajuda (secondary), then the code note, and last a separated quiet block "Precisa de cancelar?" with cancel as a text-style button (`shopMutedLinkClass` look, min 44 px), never next to reorder.
- **Cancel confirmation:** keep the dialog (focus lands on "Manter encomenda", good); style "Sim, cancelar" as the destructive-looking action only if tokens allow (terracota-escura), otherwise leave default; state in the body whether the order may already be in production only if the server tells it (Q3).
- **pt-PT register:** "encomenda" is consistent for orders (keep). Support: nav "Suporte" is the outlier; use "Apoio" (already in `generalSubject`, `orderSubject`, `newTitle`), page heading "Fale connosco" for the new-request form, list "Os seus pedidos de apoio". Account erase: "Apagar conta" everywhere (no "Eliminar a minha conta"); "Eliminar" currently used for addresses: pick "Apagar" for data/account and "Retirar" for list items. "sacola" alternatives (owner decision): "cesto" (neutral), "saco" (literal pt-PT), "carrinho" (most common, but retail tone). Also unify "ligação" over "link".
- Copy checks: no "compre/promoção/exclusivo" found in the new texts; no response-time promise (cancel verifying text says "enviamos um e-mail quando estiver concluído", no time). Product lead time "em cerca de N dias" is an estimate required before payment, keep.

## Slices

| Slice | Files | Acceptance criteria | Risk |
|---|---|---|---|
| R1 Cancel states | `order-cancel.tsx` | Verifying/NotEligible use Info style; message region always mounted; after confirm, focus moves to the message; NotEligible includes the help link; busy button `aria-busy`. | Low |
| R2 Order detail hierarchy | `order-detail.tsx`, `order-cancel.tsx` | Cancel is quiet, separated, last; reorder and help stay together; no new API; gate "shown only when eligible" unchanged. | Low |
| R3 Persist pending-refund | server fn `getAccountCancelState` (type `account-cancel-types.ts`), `order-cancel.tsx`, texts x4 | State `pending` returned by server; "a confirmar" shown after reload with no cancel button. Critical zone: `ecommerce-integrations` + `financial-auditor` review. | Medium-High |
| R4 ERP switches | `customer-switches-card.tsx` | Refetch on failure/conflict; `aria-describedby` to warning; reason text when disabled without `Shop.Manage`; no "DI-31" in UI; confirm dialog when turning ON; visible error with retry instead of `null`. Gates unchanged. | Low |
| R5 Nav and Moradas | `account-nav.tsx`, `settings.index.tsx`, `addresses-list.tsx`, `shop-texts.ts` | Nav at 360 px has no scroll (4 items) or shows a scroll cue; Moradas reachable from Definições; `aria-current` kept. Depends on Q1. | Medium |
| R6 Consent field | `newsletter-consent-field.tsx`, `legal-link.tsx` usage, `newsletter-section.tsx` | 44 px hit area; privacy link present on home consent (after Q5); link does not discard sign-up state. | Low-Medium |
| R7 Funnel readability | `shop-funnel-panel.tsx`, `order-ops-panels.tsx` | Drop or hide the always-zero views columns until counted; `(!)` gets sr text; clearer column names; table scroll tested at 360 px. | Low |
| R8 Invoices and tokens | `order-invoices.tsx`, `newsletter-token-page.tsx`, `waitlist-token-page.tsx` | Open in new tab or confirm intent; reserve space while loading; `Link` for internal paths; same confirm model for both token pages (Q7). | Low |
| R9 Admin assign | `support-ticket-panel.tsx` | Reason text when select disabled; retry on assignees error; confirm per Q6. | Low |
| R10 Terminology | `shop-texts.ts` pt (then en/es) | Terms per IA section; `npm run check:consistency` and typecheck pass. Needs Q2/Q3 decisions. | Low |

## Verification

`design-review` signed in at 360, 768, 1280 px: order detail with eligible, pending and not-eligible orders (focus after cancel, screen reader announcement), nav row, favorites, consent checkbox hit area, `/admin/markets` switches (with and without `Shop.Manage`, forced version conflict), funnel and orders panels at 360 px, token pages with valid/expired tokens. Run `npm run typecheck`, `npm run lint`, `npm run format:check`; `check:consistency` only if enums change (R3).

## Open questions

1. Moradas under Definições (recommended) or in the main nav?
2. Final words: "Apoio" vs "Suporte"; "Apagar" vs "Eliminar"; "ligação" vs "link".
3. "sacola": cesto, saco or carrinho? Should the cancel dialog mention production state when the server can say so?
4. Should the cancel button be hidden once any refund is pending (current) and a "pending" line shown instead (R3)?
5. Does the home newsletter need the privacy link in its consent text (legal check)?
6. Should assigning a ticket owned by someone else to a third person also confirm?
7. Newsletter unsubscribe: one click on load (current) or confirm button like the waitlist?
8. Switch ON for cancellation/documents: require a confirm dialog and who may flip it (`Shop.Manage` only, or a dedicated action)?
