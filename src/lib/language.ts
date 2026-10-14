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
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {
      /* localStorage unavailable — the preference won't persist, but the language change still works for this visit. */
    }
  }

  return { language, setLanguage } as const;
}
