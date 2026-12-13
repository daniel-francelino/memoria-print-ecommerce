import { languageFromLocale, type Language } from "@/lib/shared/language";
import type { PublicMarket } from "@/lib/site/shop/catalog-types";

export const TERMS_LOCALE_BY_LANGUAGE: Partial<Record<Language, string>> = { pt: "pt-PT" };

type MarketLocales = Pick<PublicMarket, "locales" | "defaultLocale">;

const availableLocales = (market: MarketLocales): string[] => {
  const list = market.locales.length > 0 ? market.locales : [market.defaultLocale];
  return list.filter((locale): locale is string => Boolean(locale));
};

export const termsLocalesFor = (market: MarketLocales | null, language: Language): string[] => {
  if (!market) return [];
  const available = availableLocales(market);
  const wanted = TERMS_LOCALE_BY_LANGUAGE[language] ?? language;
  if (available.includes(wanted)) return [wanted];
  const fallback = market.defaultLocale ?? available[0];
  return fallback ? [fallback] : [];
};

export const marketLanguage = (market: MarketLocales | null): Language | null =>
  languageFromLocale(market?.defaultLocale);
