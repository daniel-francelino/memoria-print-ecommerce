import { copyrightLine, COPYRIGHT_BRAND_NAME } from "@/lib/shared/content/copyright";
import { EMAIL_ADDRESS, INSTAGRAM_URL, SITE_URL, WHATSAPP_NUMBER } from "@/lib/shared/contact";
import { EmailLocale } from "@/lib/shared/email/types";
import type { ValueOf } from "@/lib/shared/enums";
import type { Language } from "@/lib/shared/language";
import { LegalPage, localizedLegalPath } from "@/lib/shared/legal-paths";

export const EMAIL_COLORS = {
  areia: "#F5EFE7",
  areiaClara: "#FBF7F0",
  areiaEscura: "#EDE3D3",
  borda: "#E4D8C6",
  tinta: "#46301F",
  tintaSuave: "#7A5C42",
  terracota: "#D9412E",
  terracotaEscura: "#B83623",
} as const;

export const EMAIL_CONTRAST_PAIRS = [
  { label: "body", foreground: EMAIL_COLORS.tinta, background: EMAIL_COLORS.areiaClara },
  { label: "body on outer", foreground: EMAIL_COLORS.tinta, background: EMAIL_COLORS.areia },
  {
    label: "code and summary",
    foreground: EMAIL_COLORS.tinta,
    background: EMAIL_COLORS.areiaEscura,
  },
  { label: "muted", foreground: EMAIL_COLORS.tintaSuave, background: EMAIL_COLORS.areiaClara },
  { label: "footer", foreground: EMAIL_COLORS.tintaSuave, background: EMAIL_COLORS.areia },
  { label: "link", foreground: EMAIL_COLORS.terracotaEscura, background: EMAIL_COLORS.areiaClara },
  {
    label: "button",
    foreground: EMAIL_COLORS.areiaClara,
    background: EMAIL_COLORS.terracotaEscura,
  },
] as const;

export const EMAIL_LOGO_PATH = "/icons/transparent_logo.png";
export const EMAIL_LOGO_WIDTH = 140;
export const EMAIL_LOGO_HEIGHT = 78;
export const EMAIL_CONTAINER_WIDTH = 600;
export const EMAIL_MAX_SUMMARY_LINES = 20;
export const EMAIL_PREHEADER_PAD_LENGTH = 90;
export const EMAIL_MOBILE_BREAKPOINT = 620;

const HEADING_FONT = "'Playfair Display',Georgia,'Times New Roman',serif";
const BODY_FONT = "'DM Sans',Arial,Helvetica,sans-serif";
const CODE_FONT = "'Courier New',Courier,monospace";
const HTTPS_PROTOCOL = "https:";
const PREHEADER_FILLER = "&zwnj;&nbsp;";
const BUTTON_MIN_WIDTH = 180;
const BUTTON_MAX_WIDTH = 520;
const BUTTON_CHAR_WIDTH = 10;
const BUTTON_PADDING_WIDTH = 56;
const BUTTON_HEIGHT = 48;
const MOBILE_CLASS = "mp-container";
const MOBILE_PAD_CLASS = "mp-pad";

export const EmailFooterKind = {
  Order: "order",
  Request: "request",
  Account: "account",
  Newsletter: "newsletter",
} as const;
export type EmailFooterKind = ValueOf<typeof EmailFooterKind>;

export const EmailTone = { Info: "info", Alert: "alert" } as const;
export type EmailTone = ValueOf<typeof EmailTone>;

export type EmailLegalInfo = {
  companyName?: string | undefined;
  vatId?: string | undefined;
  address?: string | undefined;
  complaintsBookUrl?: string | undefined;
  ralUrl?: string | undefined;
};

export const EMAIL_LEGAL_INFO: EmailLegalInfo = {};

type LayoutCopy = {
  privacy: string;
  terms: string;
  contact: string;
  whatsapp: string;
  instagram: string;
  complaintsBook: string;
  ral: string;
  vatId: string;
  unsubscribe: string;
  consent: string;
  fallbackLink: string;
  reasons: Record<EmailFooterKind, string>;
};

const LAYOUT_COPY: Record<EmailLocale, LayoutCopy> = {
  [EmailLocale.PtPt]: {
    privacy: "Privacidade",
    terms: "Termos",
    contact: "Dúvidas? Fale connosco",
    whatsapp: "WhatsApp",
    instagram: "Instagram",
    complaintsBook: "Livro de Reclamações",
    ral: "RAL",
    vatId: "NIF",
    unsubscribe: "Cancelar subscrição",
    consent: "Pode retirar o seu consentimento em qualquer altura.",
    fallbackLink: "Se o botão não abrir, use esta ligação",
    reasons: {
      [EmailFooterKind.Order]: "Recebe esta mensagem porque fez um pedido na Memoria Print.",
      [EmailFooterKind.Request]:
        "Recebe esta mensagem porque este e-mail foi indicado à Memoria Print.",
      [EmailFooterKind.Account]: "Recebe esta mensagem por causa da sua conta Memoria Print.",
      [EmailFooterKind.Newsletter]:
        "Recebe esta mensagem porque subscreveu as novidades da Memoria Print.",
    },
  },
  [EmailLocale.PtBr]: {
    privacy: "Privacidade",
    terms: "Termos",
    contact: "Dúvidas? Fale com a gente",
    whatsapp: "WhatsApp",
    instagram: "Instagram",
    complaintsBook: "Livro de Reclamações",
    ral: "RAL",
    vatId: "NIF",
    unsubscribe: "Cancelar inscrição",
    consent: "Você pode retirar o seu consentimento a qualquer momento.",
    fallbackLink: "Se o botão não abrir, use este link",
    reasons: {
      [EmailFooterKind.Order]: "Você recebe esta mensagem porque fez um pedido na Memoria Print.",
      [EmailFooterKind.Request]:
        "Você recebe esta mensagem porque este e-mail foi informado à Memoria Print.",
      [EmailFooterKind.Account]: "Você recebe esta mensagem por causa da sua conta Memoria Print.",
      [EmailFooterKind.Newsletter]:
        "Você recebe esta mensagem porque se inscreveu nas novidades da Memoria Print.",
    },
  },
  [EmailLocale.En]: {
    privacy: "Privacy",
    terms: "Terms",
    contact: "Questions? Write to us",
    whatsapp: "WhatsApp",
    instagram: "Instagram",
    complaintsBook: "Complaints book",
    ral: "ADR",
    vatId: "VAT ID",
    unsubscribe: "Unsubscribe",
    consent: "You can withdraw your consent at any time.",
    fallbackLink: "If the button does not open, use this link",
    reasons: {
      [EmailFooterKind.Order]:
        "You receive this message because you placed an order at Memoria Print.",
      [EmailFooterKind.Request]:
        "You receive this message because this e-mail was given to Memoria Print.",
      [EmailFooterKind.Account]: "You receive this message because of your Memoria Print account.",
      [EmailFooterKind.Newsletter]:
        "You receive this message because you subscribed to Memoria Print news.",
    },
  },
};

const LEGAL_LANGUAGE: Record<EmailLocale, Language> = {
  [EmailLocale.PtPt]: "pt",
  [EmailLocale.PtBr]: "pt",
  [EmailLocale.En]: "en",
};

export const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const style = (props: Record<string, string | number | undefined>) =>
  Object.entries(props)
    .filter((entry): entry is [string, string | number] => entry[1] !== undefined)
    .map(([key, value]) => `${key}:${value}`)
    .join(";");

const HTTPS_PREFIX = /^https:\/\/(?![/?#])\S+$/i;
const DELETE_CODE = 0x7f;
const SPACE_CODE = 0x20;
const hasControlCharacter = (value: string) =>
  [...value].some((char) => char.charCodeAt(0) <= SPACE_CODE || char.charCodeAt(0) === DELETE_CODE);

export const safeHttpsUrl = (value: string): string | null => {
  if (!HTTPS_PREFIX.test(value) || hasControlCharacter(value)) return null;
  try {
    const url = new URL(value);
    const valid = url.protocol === HTTPS_PROTOCOL && !url.username && !url.password && url.hostname;
    return valid ? url.href : null;
  } catch {
    return null;
  }
};

const baseOf = (siteUrl: string | undefined) => {
  const safe = siteUrl ? safeHttpsUrl(siteUrl) : null;
  return (safe ?? SITE_URL).replace(/\/+$/, "");
};

const link = (url: string, label: string, extra: Record<string, string | number> = {}) =>
  `<a href="${escapeHtml(url)}" style="${style({
    color: EMAIL_COLORS.terracotaEscura,
    "text-decoration": "underline",
    ...extra,
  })}">${escapeHtml(label)}</a>`;

export const heading = (text: string) =>
  `<h2 style="${style({
    margin: "0 0 12px",
    "font-family": HEADING_FONT,
    "font-size": "20px",
    "line-height": "28px",
    "font-weight": "normal",
    color: EMAIL_COLORS.tinta,
  })}">${escapeHtml(text)}</h2>`;

export const paragraph = (text: string) =>
  `<p style="${style({
    margin: "0 0 16px",
    "font-family": BODY_FONT,
    "font-size": "16px",
    "line-height": "24px",
    color: EMAIL_COLORS.tinta,
  })}">${escapeHtml(text)}</p>`;

export const muted = (text: string, url?: string | null) => {
  const href = url ? safeHttpsUrl(url) : null;
  const tail = url ? (href ? ` ${link(href, href)}` : ` ${escapeHtml(url)}`) : "";
  return `<p style="${style({
    margin: "0 0 16px",
    "font-family": BODY_FONT,
    "font-size": "14px",
    "line-height": "21px",
    color: EMAIL_COLORS.tintaSuave,
  })}">${escapeHtml(url ? `${text}:` : text)}${tail}</p>`;
};

export type ButtonInput = { label: string; url: string; fallbackLead?: string | undefined };

export const button = ({ label, url, fallbackLead }: ButtonInput) => {
  const href = safeHttpsUrl(url);
  if (!href) return muted(label, url);
  const safeHref = escapeHtml(href);
  const safeLabel = escapeHtml(label);
  const width = Math.min(
    BUTTON_MAX_WIDTH,
    Math.max(BUTTON_MIN_WIDTH, label.length * BUTTON_CHAR_WIDTH + BUTTON_PADDING_WIDTH),
  );
  const vml = `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeHref}" style="${style({ height: `${BUTTON_HEIGHT}px`, "v-text-anchor": "middle", width: `${width}px` })}" arcsize="17%" stroke="f" fillcolor="${EMAIL_COLORS.terracotaEscura}"><w:anchorlock/><center style="${style({ color: EMAIL_COLORS.areiaClara, "font-family": "Arial,sans-serif", "font-size": "16px", "font-weight": "bold" })}">${safeLabel}</center></v:roundrect><![endif]-->`;
  const anchor = `<!--[if !mso]><!--><a href="${safeHref}" style="${style({
    display: "inline-block",
    "min-height": `${BUTTON_HEIGHT}px`,
    padding: "14px 28px",
    "box-sizing": "border-box",
    "background-color": EMAIL_COLORS.terracotaEscura,
    color: EMAIL_COLORS.areiaClara,
    "font-family": BODY_FONT,
    "font-size": "16px",
    "line-height": "20px",
    "font-weight": "bold",
    "text-decoration": "none",
    "border-radius": "8px",
  })}">${safeLabel}</a><!--<![endif]-->`;
  const fallback = fallbackLead ? muted(fallbackLead, href) : "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 16px"><tr><td align="center" bgcolor="${EMAIL_COLORS.terracotaEscura}" style="${style({ "border-radius": "8px", "background-color": EMAIL_COLORS.terracotaEscura })}">${vml}${anchor}</td></tr></table>${fallback}`;
};

export const codeBox = (label: string, code: string) =>
  `<p style="${style({
    margin: "0 0 8px",
    "font-family": BODY_FONT,
    "font-size": "14px",
    "line-height": "21px",
    color: EMAIL_COLORS.tintaSuave,
  })}">${escapeHtml(label)}</p><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 16px"><tr><td align="center" style="${style(
    {
      "background-color": EMAIL_COLORS.areiaEscura,
      border: `1px solid ${EMAIL_COLORS.borda}`,
      "border-radius": "8px",
      padding: "16px",
      "font-family": CODE_FONT,
      "font-size": "32px",
      "line-height": "40px",
      "letter-spacing": "6px",
      "font-weight": "bold",
      color: EMAIL_COLORS.tinta,
      "user-select": "all",
    },
  )}">${escapeHtml(code)}</td></tr></table>`;

const TONE_BORDER: Record<EmailTone, string> = {
  [EmailTone.Info]: EMAIL_COLORS.tintaSuave,
  [EmailTone.Alert]: EMAIL_COLORS.terracota,
};

export const notice = ({ tone, text }: { tone: EmailTone; text: string }) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 16px"><tr><td style="${style(
    {
      "background-color": EMAIL_COLORS.areiaEscura,
      "border-left": `3px solid ${TONE_BORDER[tone]}`,
      padding: "12px 16px",
      "font-family": BODY_FONT,
      "font-size": "16px",
      "line-height": "24px",
      color: EMAIL_COLORS.tinta,
    },
  )}">${escapeHtml(text)}</td></tr></table>`;

export const statusBadge = (label: string, tone: EmailTone) =>
  `<p style="${style({
    margin: "0 0 16px",
    padding: "2px 0 2px 10px",
    "border-left": `3px solid ${TONE_BORDER[tone]}`,
    "font-family": BODY_FONT,
    "font-size": "14px",
    "line-height": "20px",
    "font-weight": "bold",
    color: EMAIL_COLORS.tinta,
  })}">${escapeHtml(label)}</p>`;

export type SummaryLine = { name: string; quantity: number; amount: string };
export type SummaryRow = { label: string; amount: string };
export type OrderSummaryData = {
  lines: SummaryLine[];
  rows: SummaryRow[];
  total: SummaryRow;
  omittedLabel: string;
};

const summaryCell = (
  content: string,
  align: "left" | "right",
  extra: Record<string, string> = {},
) =>
  `<td align="${align}" style="${style({
    padding: "8px 12px",
    "font-family": BODY_FONT,
    "font-size": "15px",
    "line-height": "22px",
    color: EMAIL_COLORS.tinta,
    ...extra,
  })}">${escapeHtml(content)}</td>`;

export const visibleSummaryLines = (data: OrderSummaryData) =>
  data.lines.slice(0, EMAIL_MAX_SUMMARY_LINES);

export const hasOmittedSummaryLines = (data: OrderSummaryData) =>
  data.lines.length > EMAIL_MAX_SUMMARY_LINES;

export const orderSummary = (data: OrderSummaryData) => {
  const visible = visibleSummaryLines(data);
  const divider = { "border-top": `1px solid ${EMAIL_COLORS.borda}` };
  const pair = (row: SummaryRow, extra: Record<string, string>) =>
    `<tr>${summaryCell(row.label, "left", extra)}${summaryCell(row.amount, "right", extra)}</tr>`;
  const lines = visible
    .map((line) => pair({ label: `${line.name} × ${line.quantity}`, amount: line.amount }, {}))
    .join("");
  const omitted = hasOmittedSummaryLines(data)
    ? pair({ label: data.omittedLabel, amount: "" }, {})
    : "";
  const extras = data.rows.map((row, index) => pair(row, index === 0 ? divider : {})).join("");
  const total = pair(data.total, {
    "font-weight": "bold",
    ...(data.rows.length === 0 ? divider : {}),
  });
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="${style({ margin: "0 0 16px", "background-color": EMAIL_COLORS.areiaEscura, "border-radius": "8px" })}">${lines}${omitted}${extras}${total}</table>`;
};

export type AddressBlockData = { title: string; lines: string[] };

export const addressBlock = ({ title, lines }: AddressBlockData) =>
  `${heading(title)}<p style="${style({
    margin: "0 0 16px",
    "font-family": BODY_FONT,
    "font-size": "16px",
    "line-height": "24px",
    color: EMAIL_COLORS.tinta,
  })}">${lines.map(escapeHtml).join("<br>")}</p>`;

export type DeliveryEstimateData = { label: string; text: string };

export const deliveryEstimate = ({ label, text }: DeliveryEstimateData) =>
  notice({ tone: EmailTone.Info, text: `${label}: ${text}` });

const preheaderBlock = (preheader: string) =>
  `<div style="${style({
    display: "none",
    "font-size": "1px",
    "line-height": "1px",
    "max-height": "0",
    "max-width": "0",
    opacity: "0",
    overflow: "hidden",
    "mso-hide": "all",
  })}">${escapeHtml(preheader)}${PREHEADER_FILLER.repeat(
    Math.max(0, EMAIL_PREHEADER_PAD_LENGTH - preheader.length),
  )}</div>`;

export const header = (withLink: boolean, siteUrl?: string) => {
  const base = baseOf(siteUrl);
  const image = `<img src="${base}${EMAIL_LOGO_PATH}" alt="${escapeHtml(COPYRIGHT_BRAND_NAME)}" width="${EMAIL_LOGO_WIDTH}" height="${EMAIL_LOGO_HEIGHT}" style="${style(
    {
      display: "block",
      border: "0",
      margin: "0 auto",
      "font-family": HEADING_FONT,
      "font-size": "20px",
      color: EMAIL_COLORS.tinta,
    },
  )}">`;
  const content = withLink
    ? `<a href="${base}/" style="${style({ "text-decoration": "none", color: EMAIL_COLORS.tinta })}">${image}</a>`
    : image;
  return `<tr><td align="center" class="${MOBILE_PAD_CLASS}" style="${style({ padding: "28px 32px 8px", "background-color": EMAIL_COLORS.areiaClara })}">${content}</td></tr>`;
};

export type FooterInput = {
  locale: EmailLocale;
  kind: EmailFooterKind;
  unsubscribeUrl?: string | undefined;
  legal?: EmailLegalInfo | undefined;
  year?: number | undefined;
  siteUrl?: string | undefined;
};

const footerLine = (content: string) =>
  `<p style="${style({
    margin: "0 0 8px",
    "font-family": BODY_FONT,
    "font-size": "13px",
    "line-height": "20px",
    color: EMAIL_COLORS.tintaSuave,
  })}">${content}</p>`;

const optionalLinks = (
  render: (url: string, label: string) => string,
  entries: readonly (readonly [string | undefined, string])[],
) =>
  entries.flatMap(([url, label]) => {
    const href = url ? safeHttpsUrl(url) : null;
    return href ? [render(href, label)] : [];
  });

export const footer = ({ locale, kind, unsubscribeUrl, legal, year, siteUrl }: FooterInput) => {
  const base = baseOf(siteUrl);
  const siteHref = (path: string) => `${base}${path}`;
  const copy = LAYOUT_COPY[locale];
  const language = LEGAL_LANGUAGE[locale];
  const info = legal ?? EMAIL_LEGAL_INFO;
  const plain = kind === EmailFooterKind.Account;
  const lines: string[] = [
    footerLine(
      `<strong>${escapeHtml(COPYRIGHT_BRAND_NAME)}</strong>${
        info.companyName ? ` · ${escapeHtml(info.companyName)}` : ""
      }`,
    ),
    footerLine(escapeHtml(copy.reasons[kind])),
  ];
  const footLink = (url: string, label: string) =>
    link(url, label, { color: EMAIL_COLORS.tintaSuave });
  if (plain) {
    lines.push(footerLine(`${escapeHtml(copy.contact)}: ${escapeHtml(EMAIL_ADDRESS)}`));
  } else {
    lines.push(
      footerLine(
        `${escapeHtml(copy.contact)}: ${escapeHtml(EMAIL_ADDRESS)} · ${footLink(`https://wa.me/${WHATSAPP_NUMBER}`, copy.whatsapp)} · ${footLink(INSTAGRAM_URL, copy.instagram)}`,
      ),
    );
    const legalLinks = [
      footLink(siteHref(localizedLegalPath(language, LegalPage.Privacy)), copy.privacy),
      footLink(siteHref(localizedLegalPath(language, LegalPage.Terms)), copy.terms),
    ];
    legalLinks.push(
      ...optionalLinks(footLink, [
        [info.complaintsBookUrl, copy.complaintsBook],
        [info.ralUrl, copy.ral],
      ]),
    );
    lines.push(footerLine(legalLinks.join(" · ")));
  }
  if (kind === EmailFooterKind.Newsletter) {
    lines.push(
      ...optionalLinks(footLink, [[unsubscribeUrl, copy.unsubscribe]]).map(footerLine),
      footerLine(escapeHtml(copy.consent)),
    );
  }
  const identity = [info.vatId ? `${copy.vatId} ${info.vatId}` : null, info.address ?? null]
    .filter((part): part is string => part !== null)
    .map(escapeHtml)
    .join(" · ");
  if (identity) lines.push(footerLine(identity));
  lines.push(
    footerLine(escapeHtml(copyrightLine(undefined, language, year ?? new Date().getUTCFullYear()))),
  );
  return `<tr><td class="${MOBILE_PAD_CLASS}" style="${style({
    padding: "24px 32px 28px",
    "border-top": `1px solid ${EMAIL_COLORS.borda}`,
    "background-color": EMAIL_COLORS.areia,
  })}">${lines.join("")}</td></tr>`;
};

export type EmailLayoutInput = {
  locale: EmailLocale;
  preheader: string;
  title: string;
  body: string;
  footerKind: EmailFooterKind;
  unsubscribeUrl?: string | undefined;
  legal?: EmailLegalInfo | undefined;
  year?: number | undefined;
  siteUrl?: string | undefined;
};

const OFFICE_SETTINGS =
  "<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->";

const MEDIA_STYLE = `:root{color-scheme:light;supported-color-schemes:light}@media (max-width:${EMAIL_MOBILE_BREAKPOINT}px){.${MOBILE_CLASS}{width:100%!important}.${MOBILE_PAD_CLASS}{padding-left:20px!important;padding-right:20px!important}}`;

export const emailLayout = ({
  locale,
  preheader,
  title,
  body,
  footerKind,
  unsubscribeUrl,
  legal,
  year,
  siteUrl,
}: EmailLayoutInput) => {
  const safeTitle = escapeHtml(title);
  const h1 = `<h1 style="${style({
    margin: "0 0 16px",
    "font-family": HEADING_FONT,
    "font-size": "24px",
    "line-height": "32px",
    "font-weight": "normal",
    color: EMAIL_COLORS.tinta,
  })}">${safeTitle}</h1>`;
  return `<!DOCTYPE html><html lang="${locale}" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no,address=no,email=no,date=no">${OFFICE_SETTINGS}<title>${safeTitle}</title><style>${MEDIA_STYLE}</style></head><body style="${style({ margin: "0", padding: "0", "background-color": EMAIL_COLORS.areia })}">${preheaderBlock(preheader)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${EMAIL_COLORS.areia}"><tr><td align="center" style="padding:24px 12px"><table role="presentation" class="${MOBILE_CLASS}" width="${EMAIL_CONTAINER_WIDTH}" cellpadding="0" cellspacing="0" border="0" style="${style({ width: `${EMAIL_CONTAINER_WIDTH}px`, "max-width": "100%", "background-color": EMAIL_COLORS.areiaClara, border: `1px solid ${EMAIL_COLORS.borda}`, "border-radius": "8px" })}">${header(footerKind !== EmailFooterKind.Account, siteUrl)}<tr><td class="${MOBILE_PAD_CLASS}" style="padding:16px 32px 24px">${h1}${body}</td></tr>${footer({ locale, kind: footerKind, unsubscribeUrl, legal, year, siteUrl })}</table></td></tr></table></body></html>`;
};

export const fallbackLeadOf = (locale: EmailLocale) => LAYOUT_COPY[locale].fallbackLink;
