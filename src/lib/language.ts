import { useEffect, useState } from "react";

export const SUPPORTED_LANGUAGES = ["pt", "en", "es"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<Language, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
};

/** Flag shown for each language (the flag of the country whose spelling the site uses). */
export const LANGUAGE_FLAGS: Record<Language, string> = { pt: "BR", en: "GB", es: "ES" };

const LANGUAGE_STORAGE_KEY = "memoria-print-language";

/** The visitor language also lives in a cookie, so the server can lead an address without language to it. */
export const LANGUAGE_COOKIE = "memoria-print-language";

/** The first supported language of an `Accept-Language` header, or null. */
export function languageFromHeader(header: string | null | undefined): Language | null {
  for (const part of (header ?? "").split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (isSupportedLanguage(code)) return code;
  }
  return null;
}

/** Remembers the visitor language in the browser (storage and cookie). */
export function rememberLanguage(next: Language) {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
  } catch {
    /* localStorage unavailable: the cookie below still carries the choice. */
  }
  document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
}

export function isSupportedLanguage(value: string): value is Language {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/** Detects the browser's language; falls back to English when unsupported. */
function detectBrowserLanguage(): Language {
  if (typeof navigator === "undefined") return "en";
  const candidates =
    navigator.languages && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language];
  for (const candidate of candidates) {
    const code = candidate?.slice(0, 2).toLowerCase();
    if (code && isSupportedLanguage(code)) return code;
  }
  return "en";
}

/**
 * Language state shared by every page on the site.
 * Priority: stored preference > browser language > English.
 * The initial value (SSR and the first client paint) is always "en" so
 * server and client render identical HTML; real detection only runs
 * after mount, inside a client-only useEffect.
 */
export function useLanguage() {
  const [language, setLanguageState] = useState<Language>("en");

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    } catch {
      stored = null;
    }
    const next = stored && isSupportedLanguage(stored) ? stored : detectBrowserLanguage();
    setLanguageState(next);
    document.documentElement.lang = next;
  }, []);

  function setLanguage(next: Language) {
    setLanguageState(next);
    document.documentElement.lang = next;
    rememberLanguage(next);
  }

  return { language, setLanguage } as const;
}
