import { getCountries, type CountryCode } from "libphonenumber-js/min";
import type { Language } from "@/lib/shared/language";

const FIRST_COUNTRIES: CountryCode[] = ["PT", "BR"];

export type Country = { code: CountryCode; name: string };

let list: Country[] | null = null;

export const countryList = (): Country[] => {
  if (list) return list;
  const names = new Intl.DisplayNames(["pt-BR"], { type: "region" });
  const all = getCountries().map((code) => ({ code, name: names.of(code) ?? code }));
  const first = FIRST_COUNTRIES.flatMap((code) => all.filter((item) => item.code === code));
  const rest = all
    .filter((item) => !FIRST_COUNTRIES.includes(item.code))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  list = [...first, ...rest];
  return list;
};

const REGION_LOCALES: Record<Language, string> = { pt: "pt-PT", en: "en", es: "es" };

const localizedLists = new Map<Language, Country[]>();

export const countryListFor = (language: Language): Country[] => {
  const cached = localizedLists.get(language);
  if (cached) return cached;
  const locale = REGION_LOCALES[language];
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const sorted = getCountries()
    .map((code) => ({ code, name: names.of(code) ?? code }))
    .filter((item) => item.name !== item.code)
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  localizedLists.set(language, sorted);
  return sorted;
};

const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export const countryOf = (text: string | null | undefined): Country | undefined => {
  const wanted = plain(text ?? "");
  if (wanted === "") return undefined;
  return countryList().find((item) => plain(item.name) === wanted || plain(item.code) === wanted);
};
