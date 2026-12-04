# Support tickets - UI security and privacy review (S2b customer, S3b admin)

Scope: read-only review of the uncommitted UI slices. SQL/server findings are in `support-tickets-security-review.md` and are not repeated. Nothing was run in a browser; items below are code evidence unless marked (hypothesis).

## Verdict

**No blocking findings in the UI code.** The main privacy question (are staff uploads publicly readable?) is answered: no, in both storage modes (see F1). Four non-blocking findings should be fixed or accepted before launch; the browser checklist must pass before sign-off.

## What was verified (passes)

- Plain text: no `dangerouslySetInnerHTML`, no markdown or auto-linking in any support component (grep over `components/site/shop/support`, `components/site/support`, `lib/site/support`). Subject, body, note, filename and staff name are only rendered as React text nodes, `aria-label`/`alt` strings, or `whitespace-pre-wrap break-words` paragraphs. A `<script>` or `javascript:` payload is shown literally. No user string reaches `href`/`src`.
- Hrefs: the only hrefs are fixed paths, `mailtoUrl(...)` (subject is `encodeURIComponent`-encoded, so no header injection) and the signed attachment URL.
- Customer attachment: URL requested on click, 300 s TTL (`SUPPORT_ATTACHMENT_URL_SECONDS`), gated by `isSafeSupportUrl`, `rel="noopener noreferrer"`, `referrerPolicy="no-referrer"` on the img, `onError` resets so an expired link can be re-requested (`support-attachment.tsx` customer :52-66). The view type has no path field.
- Customer UI never shows notes, staff ids or assignee: `supportMessageViewSchema` carries only id/author/body/createdAt/attachments (`support-types.ts:~330`); staff is the generic "Memoria Print team" label.
- Admin notes panel is a separate dashed yellow `<section aria-labelledby>` with a lock icon, "visivel so para a equipe" badge and explicit description (`support-notes-panel.tsx:221-234`); it is never rendered inside the conversation list.
- Gates match SQL: View -> route `beforeLoad` (`index.tsx`, `$number.tsx:23-26`) and `getSupportTicket`/attachment; Reply -> reply form, notes form, assign box, upload/discard (`requireActionServer(Reply)`); Close -> close/reopen button (`support-ticket-panel.tsx:161-162`). SQL checks at `20270202001800_support_admin.sql` lines 45/89/113/185 (view), 213/259/280 (reply), 307/338/347 (close). Direct URL access without View is rejected by `beforeLoad` and by the server function.
- Customer e-mail shown only inside the View-gated detail (`support-ticket-panel.tsx:39-41`), `break-all`, text node.
- Version conflict: reply and close/reopen send `ticket.version`; `useSupportAction` toasts a specific conflict message and invalidates ticket, list and counts (`use-support-action.ts:32-41`); reply text and images stay in the form so nothing is lost.
- Staff upload: `requireActionServer(Action.Support.Reply)` first (`support-admin-upload.functions.ts:~82`), count cap 3, size cap 5 MB checked before and after read, PNG/JPEG/WebP magic bytes, extension derived from detected mime, server-generated `crypto.randomUUID()` path, rollback on partial failure (`support-admin-upload.ts:78-121`). Discard input is validated by `supportAttachmentsField` (path regex `^support/<uuid>.<ext>$`, mime/ext match), so no traversal, no other prefix, no `..`.
- Caching (customer): list and thread use `gcTime: 0`; `AccountNav` sign-out removes both keys (`account-nav.tsx` diff); `use-sign-out.ts:19` does `queryClient.clear()` for admin; customer server functions call `markNoStore`.
- returnTo: `/account/support/<n>` goes through `signInHref(location.href)` -> `safeReturnTo` (must start with a single `/`, no control chars, same-origin parse, `/account` prefix allowlist, re-emitted as pathname+search). `//evil`, `/\evil`, absolute URLs and `javascript:` are rejected.
- Copy: pt-PT public text has no promised response time and no sales wording ("A equipa vai responder na sua conta e por e-mail"; only the 30-day reopen rule is stated, which matches the SQL window). Mailto fallback shows the address and is a plain secondary link.

## Findings

### F1 - Storage-mode inconsistency between customer and staff attachments (Medium, non-blocking)
Privacy answer: the `media` Supabase bucket is private (`20261005000500_media.sql:527`, `public=false`, upsert forces it) and R2 URLs are presigned GET with `X-Amz-Expires` (`r2-storage.ts:71`); `mediaPublicStorage()` is misnamed but returns `r2ServerStorage` on the private `R2_BUCKET`, not the public site-media bucket. Staff uploads are therefore not publicly readable.
Defect: customer paths use `mediaPublicStorage()` only (`support-storage.ts:34-49`, returns null/false unless `STORAGE_PROVIDER=r2`), while staff paths use `mediaServerStorage(caller)` (`support-admin-upload.functions.ts:43-47`, `server.ts:15-17`). In Supabase mode customers cannot upload or view any image, and staff images are unreadable for the customer; staff also need `media.upload`/`media.view`/`media.delete` storage policies for upload, signing and discard, which a support-only role lacks (hypothesis from the `media` policies; unverified). Fix: pick one storage factory for support, document that R2 is required, and fail the feature closed with a clear message (attachments hidden) when it is missing.

### F2 - Staff discard can delete attached images after a lost response (Low-Medium)
`support-reply-form.tsx:67-70` calls `discardSupportReplyImages` in the failure callback, including the network `catch` path of `use-support-action.ts:43-47`. If `replySupportTicket` committed and only the response was lost, the files of a saved message are deleted. The server discard also does not check that the path is unattached (`support-admin-upload.functions.ts:92-97`); abuse needs a known uuid path, which the admin UI never exposes, so risk is low. Fix: on a thrown error do not discard (let the purge job handle orphans), and have the discard RPC/function refuse paths referenced by `support_attachments`.

### F3 - Admin attachment URL not passed through `isSafeSupportUrl` (Low)
`components/site/support/support-attachment.tsx:40,44` binds `file.url` straight to `href`/`src`; the customer side validates. The URL is server-signed so exploitation is unlikely, but the output type is a bare string (`support-admin-types.ts:256`). Reuse the guard (and require `https:` outside localhost; the guard currently also accepts `http:`).

### F4 - Admin responses with personal data and signed URLs lack `no-store` (Low, hypothesis)
Customer functions call `markNoStore`; admin GET functions (`getSupportTicket`, `getSupportAttachmentFile`, `listSupportTickets`) do not, and the queries use the default `gcTime` (5 min) and a 60 s `refetchInterval` while the tab is open (`index.tsx`, `$number.tsx:34-37`). Sign-out clears the cache, so impact is shared-device browsing history/HTTP cache only. Add `no-store` to these three responses; consider `gcTime: 0` on the ticket query.

### F5 - Unicode spoofing not stripped (Low)
`normalizeSupportText` drops C0/C1 controls only (`support-types.ts:~133-140`); bidi overrides (U+202E) and zero-width characters survive in subject, body and filenames, so a ticket can mimic another subject or a filename like `photo.exe` in the inbox. Strip U+200B-200F, U+202A-202E, U+2066-2069 in subject and filename.

### F6 - Assign UI limits and no version check (Low, product)
Only "assign to me" and "remove" exist (`support-ticket-panel.tsx:87-103`); "assign to me" silently takes over a ticket owned by a colleague with no confirmation, and `assignSupportTicket` sends no `version`, so it is last-write-wins. Acceptable for an MVP: either confirm when `assigneeName` is set or document the limitation. Reassigning to another staff member needs a picker limited to users with `support.reply`.

### F7 - Accessibility gaps (Low)
- Customer new/reply forms: field errors (`support-new-form.tsx` body/kind, `support-reply-form.tsx:~108`) are plain `<p>` not linked by `aria-describedby` and not announced; focus moves to the field but the message may not be read. Textareas get `disabled={busy}` while focused, which drops focus (use `readOnly` or keep focus on the status message).
- Honeypot wrapper is `aria-hidden` but contains an input (tabIndex -1 mitigates; confirm with axe).
- Admin: `Button size="icon"` is 36 px on fine pointers (`button.tsx:24`; 44 px only for coarse pointers), so the image-remove button is below 44 px with a mouse; acceptable under the admin rule if the project allows, otherwise raise it. Admin success/errors rely on sonner toasts (live region); the new-note and reply fields keep focus.
- Customer close dialog uses `AlertDialog` (focus trap and return OK); after a successful close the trigger unmounts and focus moves to the notice (`support-thread.tsx` effect) - verify in browser.

### F8 - Copy and locale (Info)
Admin `SupportText` mixes pt-PT and pt-BR ("Estado", "Guardar nota", "A abrir imagem", "Encomenda" next to "Equipe", "Buscar", "aba", "Voce"); admin should be pt-BR ("Status", "Salvar", "Pedido"). The admin upload errors (`support-admin-upload.ts:23-28`, "Nao foi possivel guardar") are pt-PT. "Pedido" is used for both support request and order in the admin; consider "Chamado" or "Solicitacao" for tickets.

## Browser checklist

Customer (`/account/support*`, pt-PT):
1. Signed out, open `/account/support/1`: redirected to sign-in, returns to the thread after login. Try `?returnTo=//evil.com`, `/\evil.com`, `https://evil.com`, `/account/../x`: all land on `/account`.
2. Create a ticket with subject `<script>alert(1)</script>` and body `javascript:alert(1) <img src=x onerror=alert(1)>`, image named `"><svg onload=alert(1)>.png`: shown literally in list, thread heading, messages, image button/alt; no script runs, no link created.
3. Staff reply and note exist: customer thread shows reply and images only; no note, staff name, assignee or id in DOM or in the network payloads.
4. Open an image: new tab, URL host is the storage host, link works, expires after about 5 min (click again after expiry re-requests); check Referer is absent.
5. Sign out, press Back: no ticket data rendered; no cached ticket in React Query devtools.
6. Order page: "I need help with this order" prefills the order; mailto fallback shows subject only; no response-time promise anywhere.
7. Keyboard and screen reader: tab order, label for every field, error announced on invalid submit, close dialog traps focus and returns focus, 44 px targets on mobile width.
8. Reply to a closed ticket within 30 days reopens it; after 30 days only "new request" is offered.

Admin (`/admin/site/support*`, pt-BR):
1. User without `support.view`: sidebar item hidden, `/admin/site/support` and `/admin/site/support/1` blocked (no data in network tab).
2. `support.view` only: no reply form, no notes form, no assign, no close/reopen buttons; direct POST of reply/note/assign/close is refused (403/denied).
3. `support.reply` without `support.close`: reply, note and assign work; close and reopen hidden.
4. Same XSS payloads from the customer test render as text in inbox, thread, notes and filename aria labels.
5. Notes are visually separate and labelled; confirm the reply preview/e-mail never includes them.
6. Two tabs: reply in tab A, reply in tab B with the old version: conflict toast, data reloads, typed text and images are kept; uploaded images of the failed attempt are removed.
7. Upload a renamed `.exe`/`.svg`/HTML as `.png`, a 6 MB image, 4 images: each rejected with the right message; a valid JPEG/PNG/WebP works; inspect the signed URL: private host, `X-Amz-Expires` <= 300, anonymous request after expiry fails.
8. Customer e-mail visible in the detail panel for `support.view`; not in the inbox rows.
9. Test with `STORAGE_PROVIDER` unset (Supabase mode): confirm F1 behaviour (images fail for both sides or the feature is hidden).
10. Sidebar badge and `/admin/site` card show the open count and update after replying/closing.
