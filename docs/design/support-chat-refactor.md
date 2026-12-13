# Refactor: support ticket detail as a chat (`/$lang/account/support/$number`)

Audience: developer, design-review · Status: proposta

## Current state (evidence)

- Route `src/routes/(site)/_store/$lang/account/_auth/support.$number.tsx:7-21` renders `SupportThread` (`support-thread.tsx`). The URL param is the ticket sequential `number`; the same number feeds `getSupportTicket`, `replySupportTicket`, `closeSupportTicket`, `getSupportAttachmentUrl`.
- `support-thread.tsx:91-140`: `AccountShell` (H1 = subject, width App 55rem) > muted back link (text only, no icon) > status chip + category + order ref + opened date + status hint > `AccountMessage` notice > `SupportMessages` > `SupportReplyForm` > expired/unavailable notes > `SupportCloseButton` at the page bottom (text secondary button).
- `support-messages.tsx:19-57`: `<ol>` of author groups as full-width bordered cards (staff `bg-areia-escura` + terracota left border, customer `bg-areia-clara`); a timestamp above every message; attachments rendered by `SupportAttachment`.
- `support-attachment.tsx:55-97`: each image starts as a "Ver a imagem X" button; the signed URL is fetched on click, then a 112px link opens a new tab. No auto-load.
- `support-reply-form.tsx:83-166`: H2 "Responder", 5-row textarea with visible label and char counter, `SupportImagePicker` (fieldset legend, hint text, "Adicionar imagens" button, count, 3-col previews with 44px X), honeypot `website`, e-mail fallback link, text submit button. Busy: `fieldset disabled` + `readOnly`, `useRef` double-submit guard, FormData with `Number/Body/Website/Files`. After success: `onSent` -> `refresh()` removes the list query, invalidates the ticket query, shows an Info notice "Resposta enviada." (no optimistic message, no scroll, body not preserved on error: it is preserved, images too).
- `support-close-button.tsx:54-84`: `AlertDialog` confirmation already exists (title/body/cancel/confirm texts in place); busy guard; failure goes to `onFailed` notice.
- Rules in `support-view.ts:82-97`: `supportThreadMode` = Reply | ReopenByReply (closed, `canReply`, within 30 days: `isSupportReopenable`) | Expired | Unavailable. `canCloseSupportTicket` = status != Closed. There is **no reopen endpoint**: reopening happens only by sending a reply (`texts.closedReopen`, `shop-texts.ts:1343`).
- Texts: `shop-texts.ts` `support` block at 1234 (pt), 2153 (en), 3064 (es). The "(opcional)" suffix and the "Nao envie dados de cartao..." sentence are **not** in the support block today (grep over `src` finds nothing); the new-request form is being edited by another dev, so confirm after their merge.
- Reusable: `shared/ui` `Tooltip/TooltipProvider/TooltipContent` (used in `favorites-list.tsx:169-190`), `AlertDialog`, `Textarea`; `shop-styles.ts` `shopIconButtonClass`, `shopButtonIconClass`, `shopPopInClass`, `shopAccountCardClass`, `shopMutedLinkClass`; `useSupportImages`, `pickSupportImages`, `SupportAttachment`.

## Problems

1. High: not a conversation. Cards are full-width with a left stripe, author repeated per group, a timestamp per message, no day separators, no pinned composer; the page scrolls as a whole and the reply form sits below the fold on long threads. (Brief.)
2. High: no scroll-to-last, no live region for new messages, no focus on the composer on open (`AccountShell` focuses the H1 on heading change; keep that for screen readers, see Open questions).
3. High: sending gives no pending message; feedback is a notice at the top of a long page, away from the form.
4. Medium: "Fechar pedido" sits at the page bottom, after the form; destructive-ish action without header affinity.
5. Medium: picker takes a whole fieldset (legend, hint, count, button) before the user types; hint text is permanent.
6. Medium: attachments need a click to reveal and then open a new tab; no thumbnail in the bubble.
7. Medium: sequential number is in the URL (`$number`) although the owner does not want the number shown. The page does not render it (the header uses `orderRef`, which is the order number, a different thing: keep). Treat the URL param as a separate decision (see Open questions).
8. Low: back link is text only; the status chip uses color+border (text label present, OK).

## Target layout

Container: inside `AccountShell` keep width App but constrain the chat column to `max-w-[45rem]` (~720px). Replace the H1-plus-meta block for this screen with a chat card (`rounded-2xl border border-borda bg-areia-clara`, no gradients) with fixed height `h-[calc(100dvh-<account header offset>)]`, `min-h-[28rem]`, three rows: header (shrink-0), messages (flex-1 overflow-y-auto), footer composer (shrink-0).

AccountShell stays for the nav and wrapping; pass the subject as `heading` (keeps the H1 and its focus behavior) but render it visually compact inside the card header, or hide the shell header on this route via a new prop only if the H1 duplicates (decision for developer; do not render two H1s).

Header (row, `border-b border-borda`):
- Left: `ChevronLeft` link "Voltar aos pedidos de apoio" (44px target; on 360px icon + short label "Pedidos", `aria-label` keeps the full text).
- Center/left block: subject (truncate, `title`), line below with status badge ("Aberto"/"Fechado" and the other three existing statuses, a dot icon plus text, never color alone), category and order ref (`orderRef`) in `text-xs text-tinta-suave`. Drop the long status hint from the header; show it as a one-line system note at the top of the message list (centered, small) so it still reads.
- Top right: `SupportCloseButton` as icon-only `CheckCheck` (meaning "resolved"; `XCircle` suggests error/cancel; recommend `CheckCheck`) using `shopIconButtonClass`, 44x44, wrapped in `Tooltip` "Fechar pedido" and `aria-label` same text; click opens the existing `AlertDialog` (no content change). Busy: `Loader2` spinner replaces the icon, button disabled. Hidden when `!canCloseSupportTicket`.

Messages (`role="log"`, `aria-live="polite"`, `aria-relevant="additions"`, `aria-label=messagesLabel`, `tabIndex=0` so keyboard users can scroll):
- Day separators: centered small pill with localized day ("Hoje", "Ontem" or `formatDate`), grouped from `createdAt` by local day. Use `<time>`.
- Customer bubbles right-aligned: `bg-areia-escura` is the existing neutral, so for "brand soft" use the existing terracota soft tone if a token exists in `styles.css` (check `terracota-*` derived tones); contrast tinta on it >= 4.5:1. Staff bubbles left: `bg-areia-clara` + `border-borda`. Both `max-w-[85%]` (360px) and `max-w-[75%]` from `sm`; `rounded-2xl`, with the corner toward the author squared (`rounded-br-md` / `rounded-bl-md`).
- Author label ("Você" / "Equipa Memoria Print") once per group above the first bubble (staff only shows it always; customer shows "Você" per group, text-xs, `text-tinta-suave`). Keep `groupSupportMessages` and consecutive-author grouping; time `HH:mm` small under each bubble, right/left aligned; full `formatDateTime` in the `<time title>` and `dateTime`.
- Attachments inside the bubble: grid of up to 3 square thumbnails (`size-24` mobile / `size-28`), each a link to the full image (new tab, `rel=noopener noreferrer`, existing `aria-label`). Change `SupportAttachment` to auto-load the signed URL on mount (skeleton using `shopSkeletonClass` while loading; on failure show a small "Tentar novamente" icon button, `RotateCw`, reusing `attachmentError`). Lazy-load via IntersectionObserver or `loading="lazy"`; fetch stays `getSupportAttachmentUrl`.
- Entry animation: `shopPopInClass` (or a 150ms opacity+translate) only for bubbles added after first render, `motion-reduce:animate-none`.
- Empty state (thread with zero messages, rare): centered icon `MessageCircle` + short text (new key `emptyChat`); the composer is shown if allowed.
- Pending bubble: after submit append a local optimistic bubble (customer side, 70% opacity, `Loader2` + "A enviar…" instead of time, thumbnails from blob URLs). On success it is replaced by the refetched server messages (`invalidateQueries` as today) and `replyDone` notice is **not** shown (the bubble is the confirmation). On failure the bubble stays marked with `AlertCircle` + "Não enviada" + "Tentar novamente" (re-run submit with the same body/files) and "Descartar"; body/files are restored to the composer only if retry is not chosen. Keep `running` ref guard so retry cannot double-send.

Composer (footer, `border-t border-borda`, `bg-areia-clara`, `pb-[max(0.75rem,env(safe-area-inset-bottom))]`):
- Thumbnails strip above the field (only when files exist): 56px squares with a 44px-target X (visual 24px inside, hit area via padding), count "2 de 3" inline as `aria-live` text. Error text (`images.error`) in `role=alert` just above the strip.
- Row: attach `Paperclip` icon button (left), auto-growing `Textarea` (rows=1, grows to `max-h-40`, then scrolls; `field-sizing-content` is not safe on all targets, so resize via `scrollHeight` in an effect), send `Send` icon button (right, 44px, primary `siteButtonClass`-like). Both icon buttons: `Tooltip` + `aria-label`. The attach tooltip carries the limits (`attachmentsHint`, "Até 3 imagens JPEG, PNG ou WebP, com no máximo 5 MB cada.") and the button has `aria-describedby` pointing at a visually-hidden copy; disabled when `images.length >= 3`.
- Textarea has `aria-label={replyLabel}` (no visible label, no visible counter); show the counter only when `body.length > 0.9 * SUPPORT_BODY_MAX` (`aria-live`, role status). `maxLength` is not set; validation stays `isSupportReplyValid`. Invalid state: red border + `role=alert` line (not color alone).
- Send enabled when the body is valid or has content; while busy: textarea `readOnly` + `aria-disabled`, both icon buttons `disabled`, send shows `Loader2`, `aria-busy` on the form. (Keep `fieldset disabled`; but `disabled` textarea loses focus: keep `readOnly` for the textarea so focus is not lost and restore focus to the field after send.)
- Keyboard decision: Enter = new line, Ctrl/Cmd+Enter = send, on every device. Rationale: messages here are support texts up to 4000 chars (longer than chat one-liners); IME composition (Japanese/Chinese users, Android predictive keyboards) fires Enter to confirm a candidate (guard `event.nativeEvent.isComposing` and `keyCode 229` anyway), and mobile soft keyboards have no Shift modifier, so "Enter sends" would make multi-line impossible on phones and cause accidental sends. The send button is always visible. Add the shortcut to the send tooltip ("Enviar (Ctrl+Enter)"). If the owner insists on WhatsApp-desktop behavior: Enter sends only when `(pointer: fine)`, Shift+Enter breaks, never while `isComposing`; mobile stays Enter = newline (open question).
- Honeypot field and `Website` form field unchanged. E-mail fallback link moves to a small `text-xs` line under the closed/unavailable banner and into the header overflow-free area (keep it, it is an existing affordance): place it under the composer as a one-line muted link on desktop, hidden behind nothing on mobile (can wrap).
- Closed state: composer replaced by a banner (`Lock` icon + "Pedido fechado"). Per current rules: if `mode === ReopenByReply`, banner text uses `closedReopen` and a "Reabrir" button which only reveals the composer client-side (no API; the first sent reply reopens it, as today). If `Expired`: `closedExpired` + link "Novo pedido de apoio". If `Unavailable` (open but cannot reply): `replyUnavailable`. Header close button hidden when closed.
- Mobile keyboard: use `100dvh` and `interactive-widget=resizes-content` is not controllable per page, so rely on the container's `dvh` height plus `visualViewport` resize handler to keep the composer visible; scroll to bottom on focus. Messages area `overscroll-contain`.
- Scroll rules: scroll to bottom on first render and after our own send; for incoming updates scroll only if the user is within ~120px of the bottom, else show a small "Novas mensagens" `ChevronDown` button. `scroll-behavior: smooth` only when not `prefers-reduced-motion`.
- Focus: on open focus the textarea when composer is present and the user did not arrive via keyboard on the H1... Per `AccountShell` the H1 takes focus on heading change; recommend focusing the textarea in a `requestAnimationFrame` after mount only when `mode` allows reply (accept that the H1 focus is superseded; on mobile avoid auto-opening the keyboard: focus only on `(pointer: fine)`; open question).

New text keys (pt, en, es; follow the existing triple in `shop-texts.ts` type at ~441 and the three blocks 1234/2153/3064): `emptyChat`, `today`, `yesterday`, `notSent`, `retry`, `discard`, `reopenAction`, `closedBanner` ("Pedido fechado"), `sendLabel`, `sendTooltip`, `attachLabel`, `newMessages`, `backShort`. Reuse: `closeButton` (tooltip + aria-label), `replySending`, `attachmentsHint`, `removeImage`, `previewAlt`, `imageCount`, `statuses.*`, `authors.*`. Remove after migration: `replyHeading`, `replyLabel` visible usage, `replySubmit`, `addImages` if unused (do not delete before the other dev's form merges).

## Preserved behavior

- API calls: `getSupportTicket`, `replySupportTicket` (FormData fields unchanged), `closeSupportTicket`, `getSupportAttachmentUrl`; query keys and `refresh()` invalidation; `useSessionExpiry`.
- Rules: `supportThreadMode`, `canCloseSupportTicket`, reopen-by-reply within 30 days, 3 images JPEG/PNG/WebP 5 MB (`pickSupportImages`), body 1-4000, honeypot, error mapping through `supportFailureMessage`.
- Gates: route stays under `_auth`; no new permission. Sequential support number not shown anywhere new.
- Separate items (not part of this refactor unless approved): (a) a real reopen endpoint (today "Reabrir" would be UI-only); (b) replacing `$number` in the URL with an opaque id (needs server/SQL change); (c) polling/realtime for staff replies (today only refetch after own actions and on mount).

## Steps

1. PR-1 (low risk) texts + helpers: add new keys in 3 languages, `groupSupportMessagesByDay` pure helper in `support-view.ts` (+ unit test). Files: `shop-texts.ts` (shared with the other dev: rebase, add keys only inside `support` and `ShopTexts` type), `support-view.ts`, `support-view.test.ts`. AC: typecheck/lint pass, helper test covers day boundaries and ordering.
2. PR-2 read-only chat: new `support-chat-header.tsx`, `support-bubble.tsx`; rewrite `support-messages.tsx` as `role=log` scroll area with bubbles, day separators, scroll-to-bottom; `SupportAttachment` auto-load thumbnails; `support-thread.tsx` layout (chat card, back link icon). AC: 360px and 1280px render; bubbles <=85%; no horizontal scroll; thumbnails open in a new tab; reduced motion has no animation; live region announces added messages.
3. PR-3 close action: `support-close-button.tsx` icon-only + Tooltip in header; dialog untouched. AC: tooltip, aria-label, focus ring, spinner while busy, hidden on closed.
4. PR-4 composer: rewrite `support-reply-form.tsx` (auto-grow textarea, icon buttons, shortcuts) and `support-image-picker.tsx` (clip button + thumbnail strip; it is shared with `support-new-form.tsx`, so keep it backward compatible or add a `variant="chat"` and let the other dev's form keep the current variant until aligned). AC: Enter newline, Ctrl/Cmd+Enter sends, no send during IME composition, fields disabled while busy, counter only near limit, limits only in tooltip/`aria-describedby`.
5. PR-5 pending/error: optimistic bubble, retry/discard, closed banner and "Reabrir" (client-side reveal). AC: failure keeps text and files, retry cannot double-send, closed + reopenable shows banner then composer, expired shows new-request link.
6. PR-6 polish: scroll-to-bottom pill, `visualViewport` handling, focus rule, remove dead texts.

## Files in common with the other developer (support form + "Pedido enviado")

`src/components/site/shop/support/support-image-picker.tsx` (shared by both forms), `use-support-images.ts`, `support-new-form.tsx` (read only for us), `src/lib/site/shop/shop-texts.ts` (support block, 3 languages), `support-view.ts`/`support-view.test.ts`, `src/lib/site/shop/shop-texts` type at ~441. Both git status entries already show `support-*.tsx` as modified/staged: coordinate order, merge theirs first for the picker, then PR-4.

## Verification

- design-review at 360x640 (with keyboard open via device emulation), 768, 1280: bubbles width, sticky composer, header close button in the top right, tooltips on keyboard focus, dialog focus return to the icon button.
- Keyboard: tab order back > close > messages log > attach > textarea > send; Ctrl+Enter sends; IME composition does not send.
- States: loading, not found, load error, open, answered, waiting, closed reopenable, closed expired, unavailable, sending, send failed, attachment failed, empty.
- Static: `npm run typecheck`, `npm run lint`, `npm run format:check`; unit test for the day-grouping helper; existing `support-view` tests. No build runs.
- Contrast check of the customer bubble color vs tinta (>= 4.5:1); no grays, no gradients.

## Open questions

1. Enter behavior: confirm Enter = newline + Ctrl/Cmd+Enter, or desktop-only Enter sends?
2. "Reabrir": accept a UI-only button (reply reopens), or build a real reopen action (server + permission review)?
3. Opaque URL id instead of the sequential `$number` (the number is visible in the address bar).
4. Autofocus the composer on mobile (opens the keyboard on arrival)? Recommended no.
5. Hide the `AccountShell` H1 inside the chat card or keep it as the page title above the card?
6. Should staff replies appear without reload (polling/realtime)? Not in scope today.
7. Which brand-soft token for customer bubbles (confirm in `src/styles.css`).

## Implementation notes

- Keyboard (WhatsApp/ChatGPT style): on `(hover: hover) and (pointer: fine)` Enter sends and Shift+Enter breaks the line; on touch Enter breaks the line. Ctrl/Cmd+Enter sends everywhere. IME composition (`isComposing`, keyCode 229) never sends. The send tooltip shows the matching shortcut.
- No "Reabrir" button: a reply within 30 days still reopens; a closed-reopenable thread shows a "Pedido fechado" note above the composer.
- Customer bubble `bg-terracota/15` (no dedicated soft token exists); staff bubble `bg-areia-escura` + `border-borda`. Subject stays as the page H1 above the card; the number is not rendered.
- Sending: values snapshotted on click, a pending customer bubble (spinner, 70% opacity) appears at once; it is hidden as soon as the refetch returns more messages than at send time, so it never duplicates. On failure the bubble shows "Não enviada" with "Tentar novamente" and "Descartar"; text and images stay in the composer. Retry reuses the composer values.
- "Novas mensagens" pill when new content arrives while scrolled up (>120px from the bottom); `visualViewport` resize caps the card height when the soft keyboard opens.
- Removed unused texts: `replyHeading`, `replySubmit`, `replyDone`, `attachmentView`.
