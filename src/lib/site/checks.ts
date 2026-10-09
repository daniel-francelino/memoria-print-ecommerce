import { LANGUAGE_LABELS } from "@/lib/language";

import { settingSchemas } from "./schemas";
import {
  OFF_TONE_WORDS,
  SETTING_KEYS,
  settingLabels,
  type Language,
  type SettingKey,
  type SiteIssue,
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
