import { getCountries, type CountryCode } from "libphonenumber-js/min";

/** Countries listed first in pickers, before the rest in alphabetical order. */
const FIRST_COUNTRIES: CountryCode[] = ["PT", "BR"];

export type Country = { code: CountryCode; name: string };

let list: Country[] | null = null;

/** Every country, with its name in Brazilian Portuguese, Portugal and Brazil first. Built once. */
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

/** Lower case without accents, to compare names typed by hand with the list. */
const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/**
 * The country a name (or ISO code) written in the address refers to, or `undefined` when it is
 * something else. Addresses keep the country as text, so older records may hold "Portugal",
 * "portugal" or "PT".
 */
export const countryOf = (text: string | null | undefined): Country | undefined => {
  const wanted = plain(text ?? "");
  if (wanted === "") return undefined;
  return countryList().find((item) => plain(item.name) === wanted || plain(item.code) === wanted);
};
