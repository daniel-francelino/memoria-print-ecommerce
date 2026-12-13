# Store URLs

All store pages are `/{lang}/{segment}`; the language in the URL drives the page language. Source of truth: `src/lib/shared/content/store-paths.ts` (internal file routes are `/$lang/<english-name>`; a router rewrite maps both ways). A segment from another language (e.g. `/pt/bag`) returns 404. No redirects from the old language-less URLs.

| Route | pt | en | es |
|---|---|---|---|
| bag | `/pt/sacola` | `/en/bag` | `/es/bolsa` |
| checkout | `/pt/pagamento` | `/en/checkout` | `/es/pago` |
| thanks | `/pt/obrigado` | `/en/thanks` | `/es/gracias` |
| track | `/pt/acompanhar` | `/en/track` | `/es/seguimiento` |
| collection / print | `/pt/colecao`, `/pt/print/{id}` | `/en/collection`, `/en/print/{id}` | `/es/coleccion`, `/es/print/{id}` |
| account | `/pt/conta` | `/en/account` | `/es/cuenta` |

Print URLs are `/{lang}/print/{slug}`; a uuid ref is 301-redirected to the slug (see `shop-product-slug.md`).

Account children (after the account segment): sign-in `entrar`/`sign-in`/`entrar` (+ `codigo`/`code`/`codigo`, `palavra-passe`/`password`/`contrasena`), sign-up `criar`/`sign-up`/`crear`, forgot-password `recuperar`/`forgot-password`/`recuperar`, reset-password `redefinir`/`reset-password`/`restablecer`, link `ligar`/`link`/`vincular`, addresses `moradas`/`addresses`/`direcciones`, favorites `favoritos`/`favorites`/`favoritos`, orders `pedidos`/`orders`/`pedidos` (+ `/{number}`), settings `definicoes`/`settings`/`ajustes` (+ `email`/`email`/`correo`, `eliminar`/`delete`/`eliminar`, `sessoes`/`sessions`/`sesiones`), support `apoio`/`support`/`soporte` (+ `novo`/`new`/`nuevo`, `/{number}`).

Unchanged: Google OAuth callback `/account/google/callback` (registered in Google Cloud Console, no language). Its post-login redirects use the visitor language (cookie `memoria-print-language`, then `Accept-Language`, then pt); the sign-in and link screens save the URL language to that cookie before starting Google. Stripe success/cancel URLs use the language sent by the checkout form; ERP custom payment links use pt. Account e-mail links use the e-mail locale. `returnTo` holds the public path.
