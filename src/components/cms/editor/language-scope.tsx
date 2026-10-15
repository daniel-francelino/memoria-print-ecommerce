import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { WarningTip } from "@/components/shared/admin/warning-tip";
import { LANGUAGE_LABELS } from "@/lib/shared/language";
import { SUPPORTED_LANGUAGES, type Language } from "@/lib/shared/content/types";

// The language being edited is shared by every form on screen (and kept while moving between
// blocks), so translating into English stays in English until the person picks another language.
let chosen: Language = "pt";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const setChosen = (language: Language) => {
  chosen = language;
  listeners.forEach((listener) => listener());
};

type Emptiness = Record<Language, boolean>;

type Scope = {
  /** The language the form shows. */
  language: Language;
  languages: Language[];
  /** A translatable field tells which of its languages are empty (null: it left the screen). */
  report: (id: string, empty: Emptiness | null) => void;
};

const ScopeContext = createContext<Scope | null>(null);

/** The language scope of the form this field is in; null for a field outside one (it shows all). */
export const useLanguageScope = () => useContext(ScopeContext);

/**
 * Makes the translatable fields inside show one language at a time, chosen on the tabs at the top
 * of the form (Portuguese is the reference and stays at hand when translating). Counts what is
 * still empty per language, and jumps to the language of a field that failed validation.
 */
export function LanguageScope({
  languages,
  errors,
  children,
}: {
  /** The languages the site offers. */
  languages: Language[];
  /** Field errors keyed by path (`title.en`), to jump to the language that has one. */
  errors?: Record<string, string> | undefined;
  children: ReactNode;
}) {
  const stored = useSyncExternalStore(
    subscribe,
    () => chosen,
    () => "pt" as Language,
  );
  const language = languages.includes(stored) ? stored : (languages[0] ?? "pt");
  const [reports, setReports] = useState<Record<string, Emptiness>>({});
  const container = useRef<HTMLDivElement>(null);

  const report = useCallback((id: string, empty: Emptiness | null) => {
    setReports((current) => {
      if (empty === null) {
        if (!(id in current)) return current;
        const { [id]: _removed, ...rest } = current;
        return rest;
      }
      const before = current[id];
      if (before && SUPPORTED_LANGUAGES.every((lang) => before[lang] === empty[lang])) {
        return current;
      }
      return { ...current, [id]: empty };
    });
  }, []);

  const missing = useMemo(
    () =>
      Object.fromEntries(
        languages.map((lang) => [
          lang,
          Object.values(reports).filter((field) => field[lang]).length,
        ]),
      ) as Record<Language, number>,
    [languages, reports],
  );

  // A failed save in a language that is not on screen: go there and focus the field.
  useEffect(() => {
    if (!errors) return;
    const withError = languages.filter((lang) =>
      Object.keys(errors).some((path) => path.endsWith(`.${lang}`)),
    );
    if (withError.length === 0 || withError.includes(language)) return;
    setChosen(withError[0] as Language);
    requestAnimationFrame(() =>
      container.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    );
    // Only a new set of errors moves the person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errors]);

  const value = useMemo<Scope>(
    () => ({ language, languages, report }),
    [language, languages, report],
  );

  function jumpToFirstEmpty(lang: Language) {
    setChosen(lang);
    requestAnimationFrame(() =>
      container.current?.querySelector<HTMLElement>(`[data-empty="true"][lang="${lang}"]`)?.focus(),
    );
  }

  return (
    <ScopeContext.Provider value={value}>
      <div ref={container} className="space-y-5">
        {languages.length > 1 && missing[language] > 0 ? (
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <WarningTip
              label={
                missing[language] === 1
                  ? `Falta 1 campo em ${LANGUAGE_LABELS[language]}.`
                  : `Faltam ${missing[language]} campos em ${LANGUAGE_LABELS[language]}.`
              }
            />
            <button
              type="button"
              onClick={() => jumpToFirstEmpty(language)}
              className="text-azul underline-offset-4 hover:underline"
            >
              Ir ao primeiro campo vazio
            </button>
          </p>
        ) : null}
        {children}
      </div>
    </ScopeContext.Provider>
  );
}

/**
 * The language being edited, shared by the whole Site space: the select in the top bar, the
 * language tabs of every form and the preview all follow it.
 */
export function useEditingLanguage(): [Language, (language: Language) => void] {
  const language = useSyncExternalStore(
    subscribe,
    () => chosen,
    () => "pt" as Language,
  );
  return [language, setChosen];
}
