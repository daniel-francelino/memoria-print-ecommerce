import { createContext, useContext, useSyncExternalStore } from "react";
import type { Language } from "@/lib/shared/content/types";

export let chosen: Language = "pt";

export const listeners = new Set<() => void>();

export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const setChosen = (language: Language) => {
  chosen = language;
  listeners.forEach((listener) => listener());
};

export type Emptiness = Record<Language, boolean>;

export type Scope = {
  language: Language;
  languages: Language[];
  report: (id: string, empty: Emptiness | null) => void;
};

export const ScopeContext = createContext<Scope | null>(null);

export const useLanguageScope = () => useContext(ScopeContext);

export function useEditingLanguage(): [Language, (language: Language) => void] {
  const language = useSyncExternalStore(
    subscribe,
    () => chosen,
    () => "pt" as Language,
  );
  return [language, setChosen];
}
