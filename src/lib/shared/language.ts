import { useEffect, useState } from "react";
import { attempt } from "@/lib/shared/attempt";

export const SUPPORTED_LANGUAGES = ["pt", "en", "es"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<Language, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
};

export const LANGUAGE_FLAGS: Record<Language, string> = { pt: "BR", en: "GB", es: "ES" };

const LANGUAGE_STORAGE_KEY = "memoria-print-language";

export const LANGUAGE_COOKIE = "memoria-print-language";

export function languageFromHeader(header: string | null | undefined): Language | null {
  for (const part of (header ?? "").split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (isSupportedLanguage(code)) return code;
  }
  return null;
}

export function rememberLanguage(next: Language) {
  attempt(() => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
  });
  document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
}

export function isSupportedLanguage(value: string): value is Language {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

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
