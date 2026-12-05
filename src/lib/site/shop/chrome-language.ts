import type { Language } from "@/lib/shared/content/types";
import {
  SUPPORTED_LANGUAGES,
  languageFromHeader,
  isSupportedLanguage,
} from "@/lib/shared/language";
import { StoredKey } from "@/lib/shared/stored-keys";
import { readStoredText } from "@/lib/shared/stored";
import { DEFAULT_SHOP_LANGUAGE } from "@/lib/site/shop/shop-texts";

export const fallbackChromeLanguage = (): Language => {
  if (typeof window === "undefined") return DEFAULT_SHOP_LANGUAGE;
  const stored = readStoredText(StoredKey.Language);
  if (stored && isSupportedLanguage(stored)) return stored;
  const header = (navigator.languages ?? [navigator.language]).join(",");
  return languageFromHeader(header) ?? SUPPORTED_LANGUAGES[0];
};
