import type { Translatable } from "@/lib/shared/content/types";
import type { Language } from "@/lib/shared/language";

export const COPYRIGHT_BRAND_NAME = "Memoria Print";

export const copyrightLine = (
  custom: Translatable | undefined,
  language: Language,
  year: number,
): string =>
  custom?.[language]?.trim() || custom?.pt?.trim() || `© ${year} ${COPYRIGHT_BRAND_NAME}`;
