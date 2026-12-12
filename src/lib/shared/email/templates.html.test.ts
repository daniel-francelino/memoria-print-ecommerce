import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderBlocksHtml, renderBlocksText, type Block } from "@/lib/shared/email/blocks";
import {
  EMAIL_COLORS,
  EMAIL_CONTRAST_PAIRS,
  EMAIL_LEGAL_INFO,
  EMAIL_LOGO_PATH,
  EmailFooterKind,
  emailLayout,
  safeHttpsUrl,
} from "@/lib/shared/email/layout";
import { PREVIEW_FIXTURES } from "@/lib/shared/email/preview-fixtures";
import { renderEmail, type TemplateInput } from "@/lib/shared/email/templates";
import { EmailLocale, EmailTemplate } from "@/lib/shared/email/types";

const LOCALES = Object.values(EmailLocale);
const SIZE_LIMIT = 100_000;
const MIN_CONTRAST = 4.5;
const GOLDEN = JSON.parse(
  readFileSync(new URL("./__golden__/templates-text.json", import.meta.url), "utf8"),
) as Record<string, { subject: string; text: string }>;
const STYLES = readFileSync(new URL("../../../styles.css", import.meta.url), "utf8");
const TOKENS = {
  areia: "areia",
  areiaClara: "areia-clara",
  areiaEscura: "areia-escura",
  borda: "borda",
  tinta: "tinta",
  tintaSuave: "tinta-suave",
  terracota: "terracota",
  terracotaEscura: "terracota-escura",
} as const;
const normalizeSpace = (value: string) => value.replace(/[\u00a0\u202f]/g, " ");
const declarationsOf = (html: string) =>
  [...html.matchAll(/style="([^"]*)"/g)].map((match) =>
    (match[1] ?? "")
      .split(";")
      .filter(Boolean)
      .map((declaration) => {
        const index = declaration.indexOf(":");
        return [declaration.slice(0, index).trim(), declaration.slice(index + 1).trim()] as const;
      }),
  );

const URL_FIELDS = [
  "confirmUrl",
  "forgetUrl",
  "unsubscribeUrl",
  "ticketUrl",
  "orderUrl",
  "trackingUrl",
];
const urlsOf = (input: TemplateInput) =>
  Object.entries(input)
    .filter(([key, value]) => URL_FIELDS.includes(key) && typeof value === "string")
    .map(([, value]) => value as string);

const hrefsOf = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
const tagCount = (html: string, tag: string) =>
  html.match(new RegExp(`<${tag}[\\s>]`, "g"))?.length ?? 0;
const occurrences = (haystack: string, needle: string) => haystack.split(needle).length - 1;

const luminance = (hex: string) => {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const contrast = (foreground: string, background: string) => {
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

const matrix = LOCALES.flatMap((locale) =>
  PREVIEW_FIXTURES.map((input, index) => ({ locale, input, index })),
);

describe("text regression", () => {
  it("keeps subject and text identical to the pre-HTML copy", () => {
    for (const { locale, input, index } of matrix) {
      const mail = renderEmail(locale, input);
      const golden = GOLDEN[`${locale}#${index}`];
      expect({
        subject: normalizeSpace(mail.subject),
        text: normalizeSpace(mail.text),
      }).toEqual({
        subject: normalizeSpace(golden?.subject ?? ""),
        text: normalizeSpace(golden?.text ?? ""),
      });
    }
  });
});

describe("render matrix", () => {
  it("renders non-empty subject, text and html for every template and locale", () => {
    const covered = new Set(PREVIEW_FIXTURES.map((input) => input.template));
    expect([...covered].sort()).toEqual(Object.values(EmailTemplate).sort());
    for (const { locale, input } of matrix) {
      const mail = renderEmail(locale, input);
      expect(mail.subject).toMatch(/^[^\n\r]{10,200}$/);
      expect(mail.text.trim()).toBe(mail.text);
      expect(mail.text.length).toBeGreaterThan(20);
      expect(mail.text).not.toMatch(/\n{3,}/);
      expect(mail.html.startsWith("<!DOCTYPE html>")).toBe(true);
      expect(mail.html.endsWith("</html>")).toBe(true);
      expect(mail.html).toContain(`<title>${mail.subject.replace(/&/g, "&amp;")}</title>`);
    }
  });

  it("leaves no unresolved variables", () => {
    for (const { locale, input } of matrix) {
      const mail = renderEmail(locale, input);
      for (const part of [mail.subject, mail.text, mail.html]) {
        expect(part).not.toMatch(/undefined|\bnull\b|\$\{|\[object/);
      }
      expect(`${mail.subject}${mail.text}`).not.toContain("{");
    }
  });
});

describe("special characters in payloads", () => {
  const SPECIAL_URL = `https://x.example/a?b=1&c="<i>"`;
  const special = (input: TemplateInput): TemplateInput => {
    const copy: Record<string, unknown> = { ...input };
    for (const key of Object.keys(copy)) {
      if (key === "orderNumber") copy[key] = `MP-<b>&"1"`;
      if (URL_FIELDS.includes(key) && typeof copy[key] === "string") copy[key] = SPECIAL_URL;
    }
    return copy as TemplateInput;
  };

  it("never emits raw markup from order numbers or urls", () => {
    for (const { locale, input } of matrix) {
      const { html } = renderEmail(locale, special(input));
      expect(html).not.toContain("<b>");
      expect(html).not.toContain("<i>");
      expect(html).not.toMatch(/="[^"]*"[^ >/]/);
      for (const href of hrefsOf(html)) expect(href).not.toMatch(/[<>"]/);
    }
  });
});

describe("safeHttpsUrl", () => {
  it.each([
    "https:evil.com",
    " https://a.com",
    "https://a.com ",
    "//host",
    "data:text/html,x",
    "JaVaScRiPt:alert(1)",
    "https://u:p@h.example",
    "https://user@h.example",
    "\nhttps://a.com",
    "https://",
    "https:///path",
    "http://a.com",
    "",
  ])("rejects %j", (value) => {
    expect(safeHttpsUrl(value)).toBeNull();
  });

  it("accepts https urls case-insensitively and returns the normalized href", () => {
    expect(safeHttpsUrl("HTTPS://Memoriaprint.pt/a b".replace(" ", "%20"))).toBe(
      "https://memoriaprint.pt/a%20b",
    );
    expect(safeHttpsUrl("https://a.example/x?y=1&z=2")).toBe("https://a.example/x?y=1&z=2");
  });
});

describe("site url", () => {
  const input = {
    template: EmailTemplate.OrderCancelled,
    orderNumber: "MP-1",
    orderUrl: "https://shop.example/pt/conta/pedidos/MP-1",
  } as const;

  it("uses the given site url for the logo and footer links, falling back to the constant", () => {
    const custom = renderEmail(EmailLocale.PtPt, input, { siteUrl: "https://shop.example/" }).html;
    expect(custom).toContain(`src="https://shop.example${EMAIL_LOGO_PATH}"`);
    expect(custom).toContain('href="https://shop.example/pt/privacidade"');
    expect(custom).not.toContain("https://memoriaprint.pt/pt/privacidade");
    const fallback = renderEmail(EmailLocale.PtPt, input, {
      siteUrl: "http://unsafe.example",
    }).html;
    expect(fallback).toContain('href="https://memoriaprint.pt/pt/privacidade"');
    expect(renderEmail(EmailLocale.PtPt, input).html).toContain(
      `src="https://memoriaprint.pt${EMAIL_LOGO_PATH}"`,
    );
  });
});

describe("button fallback link", () => {
  const FALLBACK = /If the button does not open/;
  it("appears only on confirmation e-mails", () => {
    const withFallback = new Set<EmailTemplate>([
      EmailTemplate.NewsletterConfirm,
      EmailTemplate.WaitlistConfirmation,
    ]);
    for (const input of PREVIEW_FIXTURES) {
      const { html, text } = renderEmail(EmailLocale.En, input);
      expect(FALLBACK.test(html)).toBe(withFallback.has(input.template));
      expect(text).not.toMatch(FALLBACK);
    }
  });
});

describe("document head", () => {
  it("declares office, color scheme and anti-autolink settings", () => {
    const { html } = renderEmail(EmailLocale.En, PREVIEW_FIXTURES[0] as TemplateInput);
    expect(html).toContain('xmlns:o="urn:schemas-microsoft-com:office:office"');
    expect(html).toContain("<o:PixelsPerInch>96</o:PixelsPerInch>");
    expect(html).toContain(":root{color-scheme:light");
    expect(html).toContain('<meta name="supported-color-schemes" content="light">');
    expect(html).toContain('<meta name="x-apple-disable-message-reformatting">');
    expect(html).toContain(
      '<meta name="format-detection" content="telephone=no,address=no,email=no,date=no">',
    );
  });
});

describe("escaping and links", () => {
  const ORDER = `MP-<b>&"1"`;
  const URL_WITH_MARKUP = `https://track.example/a?x=1&y="<i>"`;

  it("escapes markup in the order number and in urls", () => {
    for (const locale of LOCALES) {
      const mail = renderEmail(locale, {
        template: EmailTemplate.ShippingNotice,
        orderNumber: ORDER,
        trackingUrl: URL_WITH_MARKUP,
        trackingCode: `C<1>&"2"`,
      });
      expect(mail.html).not.toContain("<b>");
      expect(mail.html).not.toContain("<i>");
      expect(mail.html).toContain("MP-&lt;b&gt;&amp;&quot;1&quot;");
      expect(mail.html).toContain("x=1&amp;y=%22%3Ci%3E%22");
      expect(mail.html).toContain("C&lt;1&gt;&amp;&quot;2&quot;");
    }
  });

  it("turns only https urls into links", () => {
    for (const bad of [
      "javascript:alert(1)",
      "http://track.example/a",
      "mailto:a@b.example",
      "x",
    ]) {
      const mail = renderEmail(EmailLocale.En, {
        template: EmailTemplate.ShippingNotice,
        orderNumber: "MP-1",
        trackingUrl: bad,
      });
      expect(mail.html).not.toContain(`href="${bad}`);
      expect(mail.html).not.toMatch(/href="(?!https:\/\/)/);
    }
  });
});

describe("text part", () => {
  it("has no tags and carries every url as plain text", () => {
    for (const { locale, input } of matrix) {
      const mail = renderEmail(locale, input);
      expect(mail.text).not.toMatch(/<[^>]+>/);
      for (const url of urlsOf(input)) expect(mail.text).toContain(url);
    }
  });
});

describe("structure", () => {
  it("has one h1, alt on every image, absolute https links, a preheader and the locale lang", () => {
    for (const { locale, input } of matrix) {
      const { html } = renderEmail(locale, input);
      expect(tagCount(html, "h1")).toBe(1);
      const images = html.match(/<img\b[^>]*>/g) ?? [];
      expect(images.length).toBeGreaterThan(0);
      for (const image of images) expect(image).toMatch(/\balt="[^"]+"/);
      for (const href of hrefsOf(html)) expect(href).toMatch(/^https:\/\//);
      expect(html).toMatch(/mso-hide:all">[^<&]{10,}/);
      expect(html).toContain(`<html lang="${locale}"`);
      expect(html).toContain('<meta name="color-scheme" content="light">');
      expect(tagCount(html, "style")).toBe(1);
      expect(html).toMatch(/<style>:root\{[^}]*\}@media \(max-width:620px\)\{[^<]*\}<\/style>/);
      expect(html).toContain(EMAIL_LOGO_PATH);
    }
  });

  it("keeps the html under the clipping limit, also with a 20-line order", () => {
    for (const { locale, input } of matrix) {
      expect(Buffer.byteLength(renderEmail(locale, input).html)).toBeLessThan(SIZE_LIMIT);
    }
    const blocks: Block[] = [
      {
        type: "summary",
        data: {
          lines: Array.from({ length: 20 }, (_, index) => ({
            name: `Print ${index + 1}`,
            quantity: 2,
            amount: "€ 19,90",
          })),
          rows: [{ label: "Envio", amount: "€ 4,90" }],
          omittedLabel: "e mais itens",
          total: { label: "Total", amount: "€ 402,90" },
        },
      },
      { type: "button", label: "Ver", intro: "Veja", url: "https://memoriaprint.pt/pt/conta" },
    ];
    for (const locale of LOCALES) {
      const html = emailLayout({
        locale,
        preheader: "Resumo do pedido.",
        title: "Pedido",
        body: renderBlocksHtml(blocks, locale),
        footerKind: EmailFooterKind.Order,
      });
      expect(Buffer.byteLength(html)).toBeLessThan(SIZE_LIMIT);
      expect(renderBlocksText(blocks)).toContain("Print 20 x 2: € 19,90");
    }
  });

  it("caps the summary at 20 lines in html and text, keeping the omitted label and the total", () => {
    const blocks: Block[] = [
      {
        type: "summary",
        data: {
          lines: Array.from({ length: 25 }, (_, index) => ({
            name: `Print ${index + 1}`,
            quantity: 1,
            amount: "€ 10,00",
          })),
          rows: [],
          total: { label: "Total", amount: "€ 250,00" },
          omittedLabel: "e mais 5 itens",
        },
      },
    ];
    const html = renderBlocksHtml(blocks, EmailLocale.PtPt);
    const text = renderBlocksText(blocks);
    for (const part of [html, text]) {
      expect(part).toContain("Print 20");
      expect(part).not.toContain("Print 21");
      expect(part).toContain("e mais 5 itens");
      expect(part).toContain("€ 250,00");
    }
  });

  it("renders a bulletproof button with a VML fallback and at least 44px of height", () => {
    const { html } = renderEmail(EmailLocale.En, {
      template: EmailTemplate.OrderCancelled,
      orderNumber: "MP-1",
      orderUrl: "https://memoriaprint.pt/en/account/orders/MP-1",
    });
    expect(html).toContain("<!--[if mso]><v:roundrect");
    expect(html).toContain("min-height:48px");
    expect(html).toContain(`background-color:${EMAIL_COLORS.terracotaEscura}`);
    expect(html).toContain(`color:${EMAIL_COLORS.areiaClara}`);
  });
});

describe("code mails", () => {
  const codeInputs = PREVIEW_FIXTURES.filter(
    (input): input is Extract<TemplateInput, { code: string }> =>
      input.template === EmailTemplate.AccountCode || input.template === EmailTemplate.TrackingCode,
  );

  it("has no links, only the logo image, the code once and no name", () => {
    expect(codeInputs.length).toBeGreaterThan(0);
    for (const locale of LOCALES) {
      for (const input of codeInputs) {
        const mail = renderEmail(locale, input);
        expect(mail.html).not.toContain("<a ");
        expect(tagCount(mail.html, "img")).toBe(1);
        expect(occurrences(mail.text, input.code)).toBe(1);
        expect(occurrences(mail.html, input.code)).toBe(1);
        expect(mail.subject).not.toContain(input.code);
        expect(mail.html).not.toMatch(/Ol[áa]\b|Hello|Hola|\bHi\b/);
      }
    }
  });

  it("keeps links out of the security notice too", () => {
    for (const { locale, input } of matrix) {
      if (input.template !== EmailTemplate.AccountSecurityNotice) continue;
      expect(renderEmail(locale, input).html).not.toContain("<a ");
    }
  });
});

describe("footer", () => {
  const body = renderBlocksHtml([{ type: "paragraph", text: "Olá" }], EmailLocale.PtPt);
  const base = { locale: EmailLocale.PtPt, preheader: "Mensagem de teste.", title: "T", body };

  it("links localized privacy and terms and leaves legal slots out by default", () => {
    expect(EMAIL_LEGAL_INFO).toEqual({});
    const pt = emailLayout({ ...base, footerKind: EmailFooterKind.Order });
    expect(pt).toContain("https://memoriaprint.pt/pt/privacidade");
    expect(pt).toContain("https://memoriaprint.pt/pt/termos");
    expect(pt).toContain("hello@memoriaprint.pt");
    expect(pt).not.toMatch(/Reclama|RAL|NIF/);
    const en = emailLayout({ ...base, locale: EmailLocale.En, footerKind: EmailFooterKind.Order });
    expect(en).toContain("https://memoriaprint.pt/en/privacidade");
    expect(en).toContain("https://memoriaprint.pt/en/termos");
  });

  it("renders legal slots only when a value is supplied", () => {
    const html = emailLayout({
      ...base,
      footerKind: EmailFooterKind.Order,
      legal: { complaintsBookUrl: "https://reclamacoes.example/", vatId: "999999990" },
    });
    expect(html).toContain("Livro de Reclamações");
    expect(html).toContain("NIF 999999990");
    expect(html).not.toContain("RAL");
  });

  it("adds the unsubscribe link and the consent reminder for newsletters only", () => {
    const unsubscribeUrl = "https://memoriaprint.pt/newsletter/unsubscribe?token=t";
    const newsletter = emailLayout({
      ...base,
      footerKind: EmailFooterKind.Newsletter,
      unsubscribeUrl,
    });
    expect(newsletter).toContain(`href="${unsubscribeUrl}"`);
    expect(newsletter).toContain("consentimento");
    const order = emailLayout({ ...base, footerKind: EmailFooterKind.Order, unsubscribeUrl });
    expect(order).not.toContain(unsubscribeUrl);
  });
});

describe("colors", () => {
  it.each(Object.entries(TOKENS))("matches the %s token in styles.css", (key, token) => {
    const value = EMAIL_COLORS[key as keyof typeof EMAIL_COLORS];
    expect(STYLES).toMatch(new RegExp(`--${token}:\\s*${value}\\s*;`, "i"));
  });

  it("uses only EMAIL_COLORS hex values, with no named, short, rgb or hsl colors", () => {
    const allowed = new Set(Object.values(EMAIL_COLORS).map((value) => value.toUpperCase()));
    const colorProperty = /(^|-)color$|^border/;
    for (const { locale, input } of matrix) {
      const { html } = renderEmail(locale, input);
      expect(html).not.toMatch(/rgba?\(|hsla?\(|gradient|#[0-9a-f]{3}(?![0-9a-f])|#[0-9a-f]{8}\b/i);
      for (const hex of html.match(/#[0-9a-fA-F]{6}\b/g) ?? []) {
        expect(allowed.has(hex.toUpperCase())).toBe(true);
      }
      for (const declarations of declarationsOf(html)) {
        for (const [property, value] of declarations) {
          if (!colorProperty.test(property)) continue;
          const token = property.startsWith("border") ? value.split(" ").pop() : value;
          if (property.startsWith("border") && /^(0|none|\d+px)$/.test(token ?? "")) continue;
          if (property === "border-radius" || property === "border-collapse") continue;
          expect(token).toMatch(/^#[0-9A-F]{6}$/i);
        }
      }
    }
  });

  it("uses only text and background colors that are listed as contrast pairs", () => {
    const foregrounds = new Set<string>(EMAIL_CONTRAST_PAIRS.map((pair) => pair.foreground));
    const backgrounds = new Set<string>(EMAIL_CONTRAST_PAIRS.map((pair) => pair.background));
    const pairs = new Set(
      EMAIL_CONTRAST_PAIRS.map((pair) => `${pair.foreground}/${pair.background}`),
    );
    const seen = new Set<string>();
    for (const { locale, input } of matrix) {
      for (const declarations of declarationsOf(renderEmail(locale, input).html)) {
        const map = new Map(
          declarations.map(([property, value]) => [property, value.toUpperCase()]),
        );
        const foreground = map.get("color");
        const background = map.get("background-color");
        if (foreground) expect(foregrounds.has(foreground)).toBe(true);
        if (background) expect(backgrounds.has(background)).toBe(true);
        if (foreground && background) {
          expect(pairs.has(`${foreground}/${background}`)).toBe(true);
          seen.add(`${foreground}/${background}`);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(0);
  });

  it.each(
    EMAIL_CONTRAST_PAIRS.map((pair) => ({
      ...pair,
      ratio: Number(contrast(pair.foreground, pair.background).toFixed(2)),
    })),
  )("$label: $foreground on $background is $ratio:1 (4.5:1 or more)", ({ ratio }) => {
    expect(ratio).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });
});
