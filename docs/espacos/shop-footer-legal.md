# Shop footer: legal bar

## What it shows
- Legal bar under the CMS footer (`footer.columns` / `footer.minimal`), thin top border, centered, wrapping links:
  - Terms of purchase (`LegalPage.Terms`), Privacy policy (`LegalPage.Privacy`), Cookie preferences (reopens the consent banner; only when consent is enabled).
- Copyright line below: the CMS `copyright` field (localized) if filled, else `© <year> Memoria Print`.
- Same bar and copyright in the fallback footer (no CMS footer) and in the unavailable frame.
- Public CMS pages without the shop (`RenderPageView`) show only the copyright line.
- Year comes from the server (`ShopChrome.year`), so SSR and client match.

## Decisions
- Copyright entity: "Memoria Print".
- Tax ID and postal address are not shown in the footer.

## Pending
- Livro de Reclamações (electronic complaints book): NOT linked yet. Will be required for sales to consumers in Portugal; needs legal confirmation and a destination before adding the link.
- Alternative dispute resolution (RAL / EU ODR) link: to confirm with legal.
- Legal notice page, returns/shipping pages and a dedicated cookie policy page do not exist yet; no links to them.
