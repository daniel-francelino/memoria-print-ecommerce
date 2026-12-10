import type { Language } from "@/lib/shared/language";

export const LegalPage = { Privacy: "privacy", Terms: "terms" } as const;
export type LegalPage = (typeof LegalPage)[keyof typeof LegalPage];

const PRIVACY_SLUG = "privacidade";
const TERMS_SLUG = "termos";

export const PRIVACY_PATH = `/${PRIVACY_SLUG}`;
export const TERMS_PATH = `/${TERMS_SLUG}`;

const LEGAL_SLUGS: Record<LegalPage, string> = {
  [LegalPage.Privacy]: PRIVACY_SLUG,
  [LegalPage.Terms]: TERMS_SLUG,
};

export const legalSlug = (page: LegalPage) => LEGAL_SLUGS[page];
export const legalPath = (page: LegalPage) => `/${legalSlug(page)}`;
export const localizedLegalSlug = (language: Language, page: LegalPage) =>
  `${language}/${legalSlug(page)}`;
export const localizedLegalPath = (language: Language, page: LegalPage) =>
  `/${localizedLegalSlug(language, page)}`;
