import { LANGUAGE_LABELS } from "@/lib/language";

import { settingSchemas } from "./schemas";
import { blockDef, blockSchema, blockTexts, pageLabels } from "./blocks";
import {
  OFF_TONE_WORDS,
  SETTING_KEYS,
  settingLabels,
  type ChangeKey,
  type Language,
  type SettingKey,
  type SiteBlock,
  type SiteIssue,
  isFixedPage,
  type SitePage,
  type SiteSettingsMap,
  type Translatable,
} from "./types";

const lower = (text: string) => text.toLocaleLowerCase("pt-PT");

/** Off-tone words found in a text (whole words, case-insensitive). */
export const offToneWords = (text: string) => {
  const words = new Set(lower(text).split(/[^\p{L}]+/u));
  return OFF_TONE_WORDS.filter((word) => words.has(word));
};

const missing = (value: Translatable, languages: Language[]) =>
  languages.filter((lang) => !value[lang].trim());

const languageList = (languages: Language[]) =>
  languages.map((lang) => LANGUAGE_LABELS[lang]).join(", ");

/** Today as `aaaa-mm-dd` in Lisbon, to compare with the announcement dates. */
const todayInLisbon = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());

/**
 * Checks the working copy before publishing. Errors block the publication (something would be
 * missing or broken on the site); warnings are shown but do not block.
 */
export function checkSiteSettings(settings: Partial<Record<SettingKey, unknown>>): SiteIssue[] {
  const issues: SiteIssue[] = [];

  for (const key of SETTING_KEYS) {
    if (!settingSchemas[key].safeParse(settings[key]).success) {
      issues.push({
        level: "error",
        group: key,
        message: `«${settingLabels[key]}» tem dados incompletos ou inválidos. Abra, corrija e salve.`,
      });
    }
  }
  if (issues.length > 0) return issues;

  const valid = settings as SiteSettingsMap;
  const others = valid.languages.active.filter((lang) => lang !== "pt");

  const seoMissing = [
    ...new Set([
      ...missing(valid.seo_defaults.title, others),
      ...missing(valid.seo_defaults.description, others),
    ]),
  ];
  if (seoMissing.length > 0) {
    issues.push({
      level: "warning",
      group: "seo_defaults",
      message: `Falta o título ou a descrição em ${languageList(seoMissing)}. Será usado o português.`,
    });
  }

  const templates = valid.message_templates;
  const templatesMissing = [
    ...new Set([
      ...missing(templates.generic, others),
      ...missing(templates.custom, others),
      ...missing(templates.perPrint, others),
    ]),
  ];
  if (templatesMissing.length > 0) {
    issues.push({
      level: "error",
      group: "message_templates",
      message: `Faltam mensagens em ${languageList(templatesMissing)} (idioma ativo).`,
    });
  }
  if (
    valid.languages.active.some(
      (lang) => templates.perPrint[lang] && !templates.perPrint[lang].includes("{{print}}"),
    )
  ) {
    issues.push({
      level: "warning",
      group: "message_templates",
      message: "A mensagem «Quero este print» não usa {{print}}: o nome do print não vai aparecer.",
    });
  }

  const general: [SettingKey, Translatable[]][] = [
    ["navigation", Object.values(valid.navigation)],
    ["footer", [valid.footer.tagline]],
    ["labels", Object.values(valid.labels)],
  ];
  for (const [group, values] of general) {
    const absent = [...new Set(values.flatMap((value) => missing(value, others)))];
    if (absent.length > 0) {
      issues.push({
        level: "error",
        group,
        message: `«${settingLabels[group]}»: faltam textos em ${languageList(absent)} (idioma ativo).`,
      });
    }
  }

  const announcement = valid.announcement;
  if (announcement.enabled) {
    const announcementMissing = missing(announcement.text, others);
    if (announcementMissing.length > 0) {
      issues.push({
        level: "error",
        group: "announcement",
        message: `O aviso está ativado mas falta o texto em ${languageList(announcementMissing)}.`,
      });
    }
    if (announcement.endsOn && announcement.endsOn < todayInLisbon()) {
      issues.push({
        level: "warning",
        group: "announcement",
        message: "O aviso está ativado mas a data de fim já passou: não vai aparecer.",
      });
    }
  }

  const texts: [SettingKey, Translatable][] = [
    ["seo_defaults", valid.seo_defaults.title],
    ["seo_defaults", valid.seo_defaults.description],
    ["message_templates", templates.generic],
    ["message_templates", templates.custom],
    ["message_templates", templates.perPrint],
    ["announcement", announcement.text],
    ["footer", valid.footer.tagline],
  ];
  const toneByGroup = new Map<SettingKey, Set<string>>();
  for (const [group, text] of texts) {
    for (const word of offToneWords(Object.values(text).join(" "))) {
      toneByGroup.set(group, (toneByGroup.get(group) ?? new Set()).add(word));
    }
  }
  for (const [group, words] of toneByGroup) {
    issues.push({
      level: "warning",
      group,
      message: `«${settingLabels[group]}» usa ${[...words].map((word) => `«${word}»`).join(", ")}, fora do tom de voz da marca.`,
    });
  }

  return issues;
}

/**
 * Checks the pages before publishing. Visible blocks need every text in Portuguese and in the
 * other active languages (errors); hidden blocks are not published and are not checked. The SEO of
 * a page is optional; a translation missing where Portuguese was written is only a warning.
 */
/** Name of a page in messages: «Início», or the title of a new page. */
const pageName = (pages: SitePage[], key: string) => {
  if (isFixedPage(key)) return pageLabels[key];
  const page = pages.find((item) => item.key === key);
  return page?.title?.pt.trim() || (page?.slug ? `/${page.slug}` : "Página nova");
};

const pageGroup = (key: string): ChangeKey =>
  key === "home" ? "pages_home" : key === "catalog" ? "pages_catalog" : "pages_custom";

/**
 * Checks the pages and their visible blocks. New pages that are not marked «no site» are left
 * out (they do not go to the site); a block whose page is not in `pages` is always checked (the
 * editor passes only the blocks of the page it shows).
 */
export function checkPages(
  pages: SitePage[],
  blocks: SiteBlock[],
  languages: Language[],
): SiteIssue[] {
  const issues: SiteIssue[] = [];
  const others = languages.filter((lang) => lang !== "pt");
  const offSite = new Set(
    pages.filter((page) => page.kind === "custom" && !page.published).map((page) => page.key),
  );

  for (const block of [...blocks].sort((a, b) => a.sortOrder - b.sortOrder)) {
    if (!block.visible || offSite.has(block.page)) continue;
    const def = blockDef(block.type);
    const group = pageGroup(block.page);
    const item = { kind: "block" as const, page: block.page, type: block.type, id: block.id };
    const where = `${pageName(pages, block.page)} › ${def?.label ?? block.type}`;
    if (!def || !blockSchema(block.type)?.safeParse(block.content).success) {
      issues.push({
        level: "error",
        group,
        item,
        message: `«${where}» tem campos por preencher ou dados inválidos. Abra, corrija e salve.`,
      });
      continue;
    }
    const texts = blockTexts(block.type, block.content);
    const absent = [...new Set(texts.flatMap((text) => missing(text.value, others)))];
    if (absent.length > 0) {
      const count = texts.filter((text) => missing(text.value, others).length > 0).length;
      issues.push({
        level: "error",
        group,
        item,
        message: `«${where}»: ${count} ${count === 1 ? "texto sem tradução" : "textos sem tradução"} em ${languageList(absent)} (idioma ativo).`,
      });
    }
    const words = [
      ...new Set(texts.flatMap((text) => offToneWords(Object.values(text.value).join(" ")))),
    ];
    if (words.length > 0) {
      issues.push({
        level: "warning",
        group,
        item,
        message: `«${where}» usa ${words.map((word) => `«${word}»`).join(", ")}, fora do tom de voz da marca.`,
      });
    }
  }

  for (const page of pages) {
    if (offSite.has(page.key)) continue;
    const name = pageName(pages, page.key);
    const group = pageGroup(page.key);
    if (page.kind === "custom") {
      const item = { kind: "page" as const, page: page.key };
      const title = page.title ?? { pt: "", en: "", es: "" };
      const absentTitle = missing(title, others);
      if (!title.pt.trim() || absentTitle.length > 0) {
        issues.push({
          level: "error",
          group,
          item,
          message: `O título da página «${name}» falta em ${languageList(title.pt.trim() ? absentTitle : ["pt", ...absentTitle])}.`,
        });
      }
      if (!blocks.some((block) => block.page === page.key && block.visible)) {
        issues.push({
          level: "error",
          group,
          item,
          message: `A página «${name}» está marcada para o site mas não tem blocos visíveis.`,
        });
      }
    }
    const seo = [page.seo.title, page.seo.description].filter((value) => value.pt.trim());
    const absent = [...new Set(seo.flatMap((value) => missing(value, others)))];
    if (absent.length > 0) {
      issues.push({
        level: "warning",
        group,
        message: `SEO da página «${name}»: falta a tradução em ${languageList(absent)}. Será usado o português.`,
      });
    }
  }
  return issues;
}
