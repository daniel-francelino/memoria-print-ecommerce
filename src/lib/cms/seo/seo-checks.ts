import { LANGUAGE_LABELS } from "@/lib/shared/language";
import type { Language, Translatable } from "@/lib/shared/content/types";
import { SEO_DESCRIPTION_MAX, SEO_TITLE_MAX } from "@/lib/shared/seo-limits";

export { SEO_DESCRIPTION_MAX, SEO_TITLE_MAX };

export type SeoField = "title" | "description";
export type SeoWarningKind = "empty" | "too-long" | "duplicate";

export type SeoWarning = {
  field: SeoField;
  language: Language;
  kind: SeoWarningKind;
  message: string;
};

export type SeoPageValues = {
  id: string;
  name: string;
  title: Translatable;
  description: Translatable;
};

export const SEO_FIELD_LIMITS: Record<SeoField, number> = {
  title: SEO_TITLE_MAX,
  description: SEO_DESCRIPTION_MAX,
};

const FIELD_LABELS: Record<SeoField, string> = {
  title: "título",
  description: "descrição",
};

export const SEO_WARNING_TEXTS = {
  empty: (field: SeoField) =>
    `O ${FIELD_LABELS[field]} está vazio: será usado o ${FIELD_LABELS[field]} geral do site.`,
  emptyDefaults: (field: SeoField) =>
    `O ${FIELD_LABELS[field]} geral do site está vazio: as páginas sem ${FIELD_LABELS[field]} próprio ficarão sem ${FIELD_LABELS[field]}.`,
  tooLong: (field: SeoField, language: string, length: number) =>
    `O ${FIELD_LABELS[field]} em ${language} tem ${length} caracteres e pode ser cortado nos buscadores (máximo recomendado: ${SEO_FIELD_LIMITS[field]}).`,
  duplicate: (field: SeoField, language: string, names: string[]) =>
    `O ${FIELD_LABELS[field]} em ${language} é igual ao de ${names.map((name) => `«${name}»`).join(", ")}. Cada página deve ter o seu.`,
} as const;

export const normalizeSeoText = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export const seoLength = (text: string) => text.trim().length;

export function seoLengthKind(text: string, field: SeoField): "empty" | "too-long" | null {
  const length = seoLength(text);
  if (length === 0) return "empty";
  return length > SEO_FIELD_LIMITS[field] ? "too-long" : null;
}

export function findSeoDuplicates(
  pageId: string,
  text: string,
  field: SeoField,
  language: Language,
  pages: SeoPageValues[],
): SeoPageValues[] {
  const key = normalizeSeoText(text);
  if (!key) return [];
  return pages.filter(
    (page) => page.id !== pageId && normalizeSeoText(page[field][language]) === key,
  );
}

export function checkPageSeo(
  page: SeoPageValues,
  pages: SeoPageValues[],
  languages: Language[],
  isDefaults = false,
): SeoWarning[] {
  const warnings: SeoWarning[] = [];
  const fields: SeoField[] = ["title", "description"];
  for (const field of fields) {
    for (const language of languages) {
      const text = page[field][language];
      const label = LANGUAGE_LABELS[language];
      const kind = seoLengthKind(text, field);
      if (kind === "empty" && language === "pt") {
        warnings.push({
          field,
          language,
          kind,
          message: isDefaults
            ? SEO_WARNING_TEXTS.emptyDefaults(field)
            : SEO_WARNING_TEXTS.empty(field),
        });
      }
      if (kind === "empty") continue;
      if (kind === "too-long") {
        warnings.push({
          field,
          language,
          kind,
          message: SEO_WARNING_TEXTS.tooLong(field, label, seoLength(text)),
        });
      }
      const duplicates = findSeoDuplicates(page.id, text, field, language, pages);
      if (duplicates.length > 0) {
        warnings.push({
          field,
          language,
          kind: "duplicate",
          message: SEO_WARNING_TEXTS.duplicate(
            field,
            label,
            duplicates.map((duplicate) => duplicate.name),
          ),
        });
      }
    }
  }
  return warnings;
}
