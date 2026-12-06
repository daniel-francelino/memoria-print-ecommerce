import type { Language } from "@/lib/shared/language";

export const SHOP_LANGUAGE_FLAGS: Record<Language, string> = { pt: "PT", en: "GB", es: "ES" };

const CURRENCY_FLAGS: Record<string, string> = {
  EUR: "EU",
  GBP: "GB",
  USD: "US",
  CAD: "CA",
};

export const currencyFlag = (code: string): string | null => CURRENCY_FLAGS[code] ?? null;
