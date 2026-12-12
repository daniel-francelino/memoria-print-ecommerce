# E-mail templates redesign

Audience: developers implementing later. Status: phases 1-3 built (HTML sent for codes, security, confirmations, support; order mails still text-only). Checked 2026-12-11 against `dev`. `[confirmar]` = not verified in code. Complements `email-delivery.md` (transport, providers, suppression); this doc covers content and layout only.

## A. Current state

### A.1 Pipeline (code)

| Aspect | Today |
|---|---|
| Templates | `src/lib/shared/email/templates.ts`: `COPY[locale][template]` returns `{ subject, text }`. Plain strings joined by blank lines. No HTML, no layout, no logo, no footer, no preheader. |
| Locales | `pt-PT`, `pt-BR`, `en` only (`EmailLocale`). Site also has `es`: `resolveEmailLocale("es")` falls back to `en`. `pt` maps to pt-PT. |
| Send | `email-send.ts` handler: `renderEmail` then `sender.send({ to, idempotencyKey, kind, tags, subject, text })`. |
| Transport | `EmailMessage` already supports `html`, `headers`, `replyTo`; `http-sender.ts` (Resend) and `brevo-sender.ts` forward `html`/`headers`. The handler never sets them. |
| Unsubscribe | `headers.ts` `buildListUnsubscribeHeaders` (one-click) and `newsletter-unsubscribe-token.ts` exist and are tested; no sender uses them yet (campaigns not built). |
| Enqueue | SQL `shop_email_enqueue(dedupe, payload)`, errors swallowed, payload scrubbed after send. Payloads carry only minimal fields (no items, no address, no customer name). |
| Constants | `EMAIL_ADDRESS` (`hello@memoriaprint.pt`), `SITE_URL`, `INSTAGRAM_URL`, `WHATSAPP_NUMBER` in `src/lib/shared/contact.ts`; `PRIVACY_PATH`/`TERMS_PATH` in `legal-paths.ts`; brand name constant `COPYRIGHT_BRAND_NAME`. Link base at send time = env `SITE_URL`. |
| Tests | `templates.test.ts`, `email-send.test.ts`, `email-adapters.test.ts` (text only). |
| Doc drift | `email-delivery.md` says shipping/delivery are not enqueued; migrations `20270117000100` and `20270126000100` do enqueue them (`shipping_notice`, `delivery_notice`). Fix that doc when implementing. |
| Not e-mail | Supabase Auth mails (invite, reset): built-in sender, default English templates, `[auth.email.smtp]` not configured. ERP "mailto:" links open the staff mail client; no internal automatic e-mails exist. |

### A.2 Inventory

All: transactional kind, text only, no HTML, no name greeting, locales pt-PT/pt-BR/en (es missing), no preheader, no footer.

| Template | Trigger (SQL enqueue) | Recipient | Variables | Problems |
|---|---|---|---|---|
| `order_confirmation` | `shop_checkout_settle` (paid; also on replay) | checkout e-mail | orderNumber, total, currency | One line. No items, shipping, address, delivery estimate, link to order, withdrawal/made-to-order terms. Says "confirmed" though it is the only order mail. |
| `tracking_code` | `shop_tracking_request` (guest `/track`) | order e-mail | orderNumber, 6-digit code, TTL | Code unstyled; no copy-safe block. |
| `account_code` | login/sign-up, link Google, change e-mail | account e-mail | code, TTL, purpose | Same. Subject identical for sign-in and sign-up. |
| `account_security_notice` | password/credential/lock/e-mail/sessions/erase/export | account e-mail | event (9 values) | No "this was me / not me" action, no time or context; erase notice sent after deletion (no links to account). |
| `waitlist_confirmation` | `shop_waitlist_join` | waitlist e-mail | confirmUrl, forgetUrl | Raw URLs in text. |
| `newsletter_confirm` | newsletter subscribe (double opt-in) | subscriber | confirmUrl, unsubscribeUrl | Raw URLs; no consent text/purpose, no privacy link. Sent as transactional kind. |
| `support_received` | `customer_support_create` | customer | ticketNumber (unused in text), ticketUrl | Number not shown. Needs login to view. |
| `support_reply` | staff reply | customer | ticketNumber (unused), ticketUrl | Reply body not included (by design: no PII in mail; keep). |
| `shipping_notice` | `pod_shipment_email` (shipment row) | checkout e-mail | orderNumber, trackingCode?, trackingUrl? | No carrier, items, address, delivery estimate. Possible duplicate per shipment (one per shipment id, intended). |
| `delivery_notice` | `pod_milestone_email` (state delivered) | checkout e-mail | orderNumber | One line; no review/support invite. |
| `order_cancelled` | `customer_cancel` | customer | orderNumber, orderUrl | Promises refund to original method with no amount or timeline. |

### A.3 Missing e-mails

| E-mail | Exists? | Depends on |
|---|---|---|
| Payment confirmed / order received (split from confirmation) | No | Owner: one mail or two (see F). |
| Payment failed / expired | No | Webhook state names `[confirmar]`. |
| In production (POD accepted) | No | `pod_orders` state machine milestone `[confirmar]`. |
| Refund issued (amount, method, timeline) | No | Refund flow (`payments.refund`), legal timelines from owner. |
| Return / reprint / dispute updates | No | Phase 5 of roadmap. |
| Custom order: quote, art approval, approved | No | Phase 5; art approval needs link to account. |
| Abandoned cart | No | **Owner decision** (marketing consent, RGPD). Default: do not build. |
| Newsletter campaign | No | Brevo transport `email.broadcast` not built. |
| Staff alert on dead job | No (in-app notification only) | Out of scope. |
| Review/feedback request after delivery | No | Owner decision; marketing-adjacent. |

## B. Design system for e-mail

### B.1 Tokens (from `src/styles.css`; use only these)

| Token | Hex | Use in e-mail |
|---|---|---|
| areia | `#F5EFE7` | outer background |
| areia-clara | `#FBF7F0` | card/body background |
| areia-escura | `#EDE3D3` | summary rows, code box |
| borda | `#E4D8C6` | dividers (1px) |
| tinta | `#46301F` | body text (contrast on areia-clara about 11:1 [confirmar with tool]) |
| tinta-suave | `#7A5C42` | secondary text; check 4.5:1 on areia-clara before use at 12-13px |
| terracota | `#D9412E` | accents, links; button bg `#D9412E` with white text is about 4.4:1 [confirmar]: if under 4.5:1 use terracota-escura `#B83623` for button bg |
| terracota-escura | `#B83623` | button bg (preferred), link hover |
| azul/cacto/amarelo/argila | brand | status accents only, never alone (pair with icon word/label) |

No grays, no pure black/white (button text: use areia-clara `#FBF7F0`), no gradients. Define as a `EMAIL_COLORS` const in the layout module with a comment-free test asserting each value exists in `styles.css`.

### B.2 Typography

| Role | Stack | Note |
|---|---|---|
| Headings | `'Playfair Display', Georgia, 'Times New Roman', serif` | Web fonts only load in Apple Mail/iOS; Gmail/Outlook use Georgia. Design must look right in Georgia. No `@font-face` dependency; optional Google Fonts `<link>` is `[decisão]` (tracking, blocked in some clients): recommend skip. |
| Body | `'DM Sans', Arial, Helvetica, sans-serif` | Arial fallback. 16px/1.5 body, 14px small. |
| Caveat | not used | Handwriting font fails everywhere; at most a signature as an image `[decisão]`. |

### B.3 Layout and components

Single-column, 600px max, table-based, all CSS inline (a small `style()` helper in the module; a `<style>` block only for `@media (max-width:620px)` and dark mode, accepted to be dropped by some clients). Root `<html lang>` from locale, `<meta name="color-scheme" content="light">`.

| Component (function in `layout.ts`) | Spec |
|---|---|
| `emailLayout({ locale, preheader, title, body, footerKind })` | Outer table areia, inner 600px areia-clara, 1px borda, radius 8px (ignored by Outlook, fine). Returns full HTML. |
| Preheader | Hidden first block (`display:none;max-height:0;overflow:hidden;mso-hide:all`) 40-90 chars, padded with `&zwnj;&nbsp;` to stop body text leaking into the preview. |
| `header()` | Logo image centered, `width="140"`, explicit `height`, `alt="Memoria Print"`, `border:0`, links to `SITE_URL`. Needs an absolute public PNG URL (not the `/__l5e/assets-v1/...` dev path): host in R2/public or `SITE_URL/...` `[confirmar]`. Alt text styled (tinta, Georgia) so it reads when images are blocked. |
| `heading(text)` / `paragraph(text)` / `muted(text)` | Playfair 24px title (h1) and 20px section heading (h2) tinta / DM Sans 16px / 14px tinta-suave. All text escaped via `escapeHtml`. |
| `button({ label, url })` | "Bulletproof": table cell with bg + `<a>` with padding 14px 28px (min height 44px), plus VML `<v:roundrect>` inside `<!--[if mso]>` for Outlook. One primary button per mail. Label also shown as plain link under the button only for code/confirm mails (fallback). |
| `codeBox(code)` | areia-escura box, DM Sans mono-like `'Courier New', monospace` 32px, letter-spacing 6px, `user-select:all`; code is also in subject-free body text. No link, no tracking. |
| `orderSummary({ lines, subtotal, shipping, tax, total })` | Table: item name x qty, right-aligned price; divider borda; total bold. Currency via existing `formatEmailMoney`. Needs data not in payload today (see D). |
| `addressBlock` / `deliveryEstimate` | Shipping address (name, street, city, country) and estimate text; only for order mails. Address is PII: build only at send time from a new SQL read, never log. |
| `statusBadge(label, tone)` | Text label with colored left border (never color alone). |
| `notice({ tone, text })` | Callout row (areia-escura, 3px left border azul/amarelo/terracota) for security, expiry, made-to-order terms. |
| `footer(kind)` | Brand name, contact (`EMAIL_ADDRESS`, optional WhatsApp, Instagram), links Privacy `PRIVACY_PATH` and Terms `TERMS_PATH` (localized via `localizedLegalPath` `[confirmar es/en slugs]`), reason line ("You receive this because you placed an order / asked for a code"), copyright from `COPYRIGHT_BRAND_NAME`. Livro de Reclamações and RAL links: **pending, do not invent**; render slot only when a constant is set. No NIF/address/company name until owner supplies them (config constants, optional). `kind=newsletter` adds unsubscribe link and consent reminder. |

Rules: every image has `alt`; no background-image dependence; no JS; no forms; links absolute https; no tracking pixels or click-tracking on code/security/order mails (provider click tracking disabled `[confirmar in Resend]`); total HTML under 100KB (Gmail clips about 102KB); text part generated from the same structured content (not stripped HTML), URLs spelled out.

### B.4 Dark mode

Marca is light-only (`styles.css`), so: declare `color-scheme: light` meta + `:root{color-scheme:light}`; keep the logo PNG transparent with a tinta-colored wordmark that stays legible when a client force-inverts (Gmail app, Outlook): give the logo a areia-clara backing cell `[confirmar visually]`. Add `@media (prefers-color-scheme: dark)` only if testing shows unreadable inversions; do not design a dark palette.

### B.5 Structure for copy

Replace `COPY[locale][template] -> {subject,text}` with structured content: `{ subject, preheader, blocks: Block[] }` where `Block` = heading | paragraph | button | codeBox | summary | notice. One renderer produces both `html` and `text` from blocks (single source, no drift). Keep `renderEmail(locale, input)` signature, extend `RenderedEmail` to `{ subject, text, html }`, and pass `html` (+ `headers` for newsletter) in `email-send.ts`. Add `es` to `EmailLocale` (copy is a product/tone task).

## C. Per-email specification

Priority 1 = transactional critical (first release); 2 = rest; 3 = new, needs decision. Greeting: "Olá {firstName}," when a name is present, else "Olá,"; **codes and security notices never carry a name (owner decision)**. Name for order/production mails only in a later phase, after the profile name/phone feature ships; payload then gains `firstName` (nullable, from account profile, never from free text without escaping). Tone: pt-PT store voice, evoke and invite; avoid "compre", "promoção", "exclusivo". Subjects below are suggestions: pt-PT / en / es (pt-BR keeps today's wording with "seu" forms).

| P | E-mail | Subject (pt-PT / en / es) | Preheader | Content | CTA | Data needed | Name | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | `account_code` | "O seu código de acesso: {code}"? Recommend without code in subject (lock screens, logs): "O seu código de acesso" / "Your sign-in code" / "Tu código de acceso" | "Vale {n} minutos." | codeBox, validity, purpose line (Google link / new e-mail), "ignore if not you" | none (no button) | code, ttl, purpose | No | No links at all (anti-phishing). No pixel. Never logged. |
| 1 | `order_confirmation` | "Recebemos o seu pedido {n}" / "We received your order {n}" / "Hemos recibido tu pedido {n}" | "Obrigado. Aqui está o resumo." | Thanks, summary (items, subtotal, shipping, tax, total), shipping address, delivery estimate, made-to-order note (production starts after payment; personalized only after art approval), withdrawal terms link (`TERMS_PATH`), support contact | "Ver o pedido" -> account orders URL | **new payload fields**: items (name, qty, line cents), shipping cents, tax cents, address, estimate; SQL change to `shop_email_order_confirmation` (new migration, never edit old). Estimate source `[confirmar]` (shipping methods doc). | Later phase | Amounts are display copies of server values. Guests: link to `/track`. Retention: payload scrubbed after send (keep). |
| 1 | `shipping_notice` | "O seu pedido {n} seguiu viagem" / "Your order {n} has shipped" / "Tu pedido {n} está en camino" | "Acompanhe a entrega." | Carrier/tracking code (copyable), items shipped (partial shipments: say which), address city/country only, estimate | "Acompanhar envio" (trackingUrl, https only) else order page | tracking, carrier `[confirmar]`, items of the shipment | Later | Per-shipment dedupe exists. |
| 1 | Refund issued (new) | "Reembolso do pedido {n}" / "Refund for order {n}" / "Reembolso del pedido {n}" | "O valor volta ao seu meio de pagamento." | Amount, method type (no card digits), order, bank timing (provider-dependent, owner supplies wording) | "Ver o pedido" | refund amount, currency, date; new enqueue in refund flow | Later | Needs `financial-auditor` wording check; do not state days without owner/provider confirmation. |
| 1 | `account_security_notice` | "Alteração de segurança na sua conta" / "Security change on your account" / "Cambio de seguridad en tu cuenta" | "Foi feita uma alteração. Se não foi você, aja já." | Event sentence (existing copy), when (UTC to site timezone `[confirmar]`), notice callout with next step | "Proteger a conta" -> login page (no token in link) for events where it makes sense; none for erased/blocked | event, timestamp | No | No IP/device in mail (PII); `account_erased`: no links to account, only contact. |
| 2 | `order_cancelled` | existing | "O reembolso segue o prazo do seu banco." | Cancelled, refund note (no promise of days), order link | "Ver o pedido" | amount (optional) | Later | Align with refund mail to avoid duplicates (decision F4). |
| 2 | `delivery_notice` | "O seu pedido {n} chegou" / "Your order {n} has arrived" / "Tu pedido {n} ha llegado" | "Esperamos que encontre o seu lugar." | Short brand note, care/hang tip optional, support contact | "Ver o pedido" ; review CTA only if owner agrees | order number | Later | Keep short. |
| 2 | `newsletter_confirm` | "Confirme a sua subscrição" / "Confirm your subscription" / "Confirma tu suscripción" | "Falta só um clique." | What they get, consent statement, button, "not you? ignore: not added", privacy link | "Confirmar subscrição" | confirmUrl, unsubscribeUrl | No | Consent basis art. 6(1)(a) (lawyer to confirm). Footer unsubscribe + `List-Unsubscribe` one-click headers (`buildListUnsubscribeHeaders`, `https` URL from token). Send as `kind=marketing`? Keep transactional (it is a confirmation request) `[decisão, F7]`. |
| 2 | `tracking_code` | "O seu código para acompanhar o pedido {n}" | "Vale {n} minutos." | codeBox, validity | none | existing | No | As account_code. |
| 2 | `waitlist_confirmation` | "Confirme o seu e-mail" | "Para entrar na lista de espera." | Why, button, forget link | "Confirmar e-mail" | existing | No | Forget link in footer. |
| 2 | `support_received` | "Recebemos o seu pedido de apoio #{ticket}" | "Já está com a nossa equipa." | Ticket number, what happens next, reply-to guidance | "Ver o pedido de apoio" | ticketNumber, url | Later | No message content in mail. |
| 2 | `support_reply` | "A nossa equipa respondeu ao seu pedido #{ticket}" | "Leia a resposta na sua conta." | Notice only | "Ler a resposta" | same | Later | Content stays in account (PII). |
| 3 | Payment confirmed vs order received | "Pagamento confirmado" | | Split only if owner wants two mails | | | | Decision F1. |
| 3 | In production | "O seu pedido {n} está a ser produzido" | | Made-to-order explainer, estimate | "Ver o pedido" | pod milestone `[confirmar]` | Later | Decision F2. |
| 3 | Payment failed / expired | "O pagamento do pedido {n} não foi concluído" | | Retry link, no card data | "Tentar de novo" | gateway failure/expiry event | | State clarity per store rules. |
| 3 | Custom order: quote, art approval | per Phase 5 | | | | | | Out of scope until Phase 5. |
| 3 | Abandoned cart | not recommended | | Marketing consent required | | | | Decision F5. |
| 3 | Newsletter campaign | owner-authored | | Uses same layout, `footer(newsletter)`, one-click headers | | `email.broadcast` job | | After campaigns transport exists. |

## D. Technical approach and plan

### D.1 Options

| Option | Pros | Cons |
|---|---|---|
| **1. Own TS layout module (recommended)** | No dependency; runs in Workers; fits existing `templates.ts` and tests; full control of Outlook VML; HTML and text from one block model. | We maintain the table/VML code; need visual QA in clients. |
| 2. react-email | Component DX, ready bulletproof buttons, preview server. | New dependency (react-dom/server in Workers, bundle size `[confirmar]`), second rendering stack, owner prefers lean. |
| 3. MJML | Battle-tested responsive/Outlook output. | Build-time or Node-only compiler `[confirmar Workers]`, new language, dynamic data via templates is awkward, new dependency. |

Decision for owner: F8. Recommendation: option 1; revisit if e-mail count grows past about 20 templates.

### D.2 Files

| File | Purpose |
|---|---|
| `src/lib/shared/email/layout.ts` | Tokens, `escapeHtml`, components of B.3, `emailLayout`. |
| `src/lib/shared/email/blocks.ts` | `Block` types, `renderBlocksHtml`, `renderBlocksText`. |
| `src/lib/shared/email/copy/{pt-PT,pt-BR,en,es}.ts` | Per-locale copy returning blocks (split the current 360-line `COPY`). |
| `src/lib/shared/email/templates.ts` | Keeps `renderEmail`, `TemplateInput`; returns `{ subject, text, html }`. |
| `src/lib/shared/jobs/email-send.ts` | Pass `html`; newsletter confirm adds `headers`. |
| `scripts/email-preview.ts` (or dev-only route `/api/dev/email-preview?template=&locale=`, returns 404 unless `APP_ENV` dev) | Render every template with fixture data to HTML files under a gitignored folder; no send. |
| `supabase/migrations/<new>_email_order_payload.sql` | Richer order/shipping payloads (new file; critical zone, needs `ecommerce-integrations` + `financial-auditor` review). |

### D.3 Phases (each shippable alone)

| # | Phase | Scope | Risk |
|---|---|---|---|
| 1 | Layout + blocks + preview script | Modules, tokens, button, footer, text/HTML renderers, tests. No behavior change (html not yet sent). | Low |
| 2 | Codes and security (no name) **(built)** | `account_code`, `tracking_code`, `account_security_notice` in HTML; send `html` via `HTML_TEMPLATES` allowlist in `email-send.ts`. | Low-medium (code latency, no links) |
| 3 | Confirmations **(built)** | `newsletter_confirm` (with `List-Unsubscribe` only: the unsubscribe page has no one-click POST handler), `waitlist_confirmation`, support x2. | Low |
| 4 | Order mails | New payload fields (migration), `order_confirmation` with summary, `shipping_notice`, `delivery_notice`, `order_cancelled`. | High (checkout zone) |
| 5 | New mails | Refund, payment failed, in production (after decisions). | High |
| 6 | Greeting name | `firstName` after profile feature; order/production mails only. | Medium |
| 7 | `es` locale | Add `EmailLocale.Es`, copy review. | Low |
| 8 | Campaigns | Reuse layout for newsletter broadcasts. | Medium |

### D.4 Tests

| Test | Check |
|---|---|
| Render matrix | Every template x every locale returns non-empty subject, text, html. |
| No unresolved variables | No `undefined`, `null`, `{`, `${`, `[object` in subject/text/html. |
| Escaping | Order number/name/URL with `<>"&` is escaped; only https URLs rendered as links. |
| Text part | No tags; every button URL present as plain text. |
| Size | `Buffer.byteLength(html) < 100_000` per template with a large 20-line order. |
| Structure | One `<h1>`, all `<img>` have `alt`, all links absolute https, preheader present, `lang` matches locale. |
| Code mails | No `<a>` and no `<img>` besides the logo; code appears once in text and once in HTML. |
| Colors | Only tokens from `EMAIL_COLORS`; test compares to `styles.css` values. |
| Existing | `email-send.test.ts` still passes (html extra field). |

Manual (not automated): preview in Gmail web/app, Outlook desktop (Word engine), Apple Mail light/dark, images blocked; use provider test inbox or Litmus-like tool `[owner]`. Real sends only with test-mode keys, never production recipients.

## E. Acceptance criteria

1. All 11 existing templates render HTML + text in pt-PT, pt-BR, en (es once phase 7).
2. Each HTML mail: 600px table layout, inline CSS, logo with alt, preheader, footer with contact, privacy and terms links, brand colors only.
3. Primary button works in Outlook (VML) and has 44px height; fallback text link present.
4. Code and security mails contain no name, no tracking, no extra links (code mails: none).
5. Newsletter mails carry unsubscribe link in body and `List-Unsubscribe` header; `List-Unsubscribe-Post` one-click waits for a POST endpoint.
6. HTML under 100KB; text part present and readable.
7. Contrast of text/background pairs at least 4.5:1 (verified with a checker, values recorded in test).
8. No PII or code in logs; payload scrub behavior unchanged; `npm run typecheck`, `lint`, `format:check` and vitest pass.
9. Order mails show server values only (no client math) and, once phase 4 ships, total, shipping, estimate and terms link.
10. Preview script renders every template without sending.
11. Livro de Reclamações / RAL / NIF / address absent unless owner supplies constants.

## F. Risks and open questions

| # | Question | Recommendation |
|---|---|---|
| F1 | One "order received" mail or two (received + payment confirmed)? | One: payment is confirmed before the mail is sent (webhook-driven). |
| F2 | Send "in production" mail? | Yes if POD milestone exists; sets expectation for made-to-order. |
| F3 | Include order items/address in mail? (PII in transit) | Items yes; full address no, only city/country; link to account for details. |
| F4 | Cancelled + refund: one or two mails? | Keep `order_cancelled`, add refund mail on actual refund (amount known). |
| F5 | Abandoned cart? | No for now (consent and RGPD cost). |
| F6 | Review/feedback request after delivery? | Later, as a plain invitation inside delivery notice. |
| F7 | `newsletter_confirm` as transactional or marketing kind? | Transactional (confirmation request), but with unsubscribe link; lawyer to confirm. |
| F8 | Own TS module vs react-email vs MJML? | Own TS module (D.1). |
| F9 | Logo hosting: public absolute URL (R2/CDN) and a transparent PNG at 280px wide? | Host stable URL; keep file small (<30KB). |
| F10 | Web fonts in e-mail? | No; Georgia/Arial fallbacks. |
| F11 | Company legal data (name, NIF, address), Livro de Reclamações, RAL | Owner and lawyer supply; footer slots stay empty until then. |
| F12 | Refund timing wording | Owner/provider; avoid day counts until confirmed. |
| F13 | Spanish copy (`es`) | Owner approves tone; phase 7. |
| F14 | Reply-To / from names | `hello@memoriaprint.pt` as Reply-To `[confirmar monitored]`; From on `mail.` subdomain per `email-delivery.md`. |
| F15 | Timezone/date format in security notices | Site timezone, localized `Intl.DateTimeFormat`. |

Risks: order payload change is in the checkout critical zone (independent review); HTML bugs in Outlook only visible with real clients; Gmail clipping if lists grow (cap items at 20 and link to the order); phishing look-alikes on code mails (no links, consistent sender); `email-delivery.md` stale on shipping/delivery.
