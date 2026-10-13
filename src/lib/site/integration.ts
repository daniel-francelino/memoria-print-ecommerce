/**
 * Whether the public site still reads its content from the code instead of the published versions
 * of the CMS. The integration is done only when the CMS is finished (docs/site-ux-audit.md, 9).
 * Flip this to `false` when the site is wired to the releases: every notice and every
 * «registada» / «publicada» wording that depends on it follows.
 */
export const SITE_INTEGRATION_PENDING = true;

/** The one sentence that explains the pending integration, reused wherever it matters. */
export const INTEGRATION_PENDING_NOTE =
  "O site público ainda mostra o conteúdo que está no código; só passa a usar as versões daqui quando a integração for ligada.";

/** «Versão nº 3 registada.» while the site is not wired to the CMS, «publicada» afterwards. */
export const releasedText = (number: number) =>
  SITE_INTEGRATION_PENDING ? `Versão nº ${number} registada.` : `Versão nº ${number} publicada.`;
