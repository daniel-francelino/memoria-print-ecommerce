import type { Country } from "@/lib/shared/countries";

export const normalizeSearch = (text: string): string =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

const MIN_CODE_PREFIX_LENGTH = 2;
const WORD_SEPARATOR = /[\s\-'’,.()]+/;

const Tier = {
  Code: 0,
  NamePrefix: 1,
  WordPrefix: 2,
  CodePrefix: 3,
  NameContains: 4,
  None: 5,
} as const;

const tierOf = (country: Country, query: string): number => {
  const name = normalizeSearch(country.name);
  const code = country.code.toLowerCase();
  if (code === query) return Tier.Code;
  if (name.startsWith(query)) return Tier.NamePrefix;
  if (name.split(WORD_SEPARATOR).some((word) => word.startsWith(query))) return Tier.WordPrefix;
  if (query.length >= MIN_CODE_PREFIX_LENGTH && code.startsWith(query)) return Tier.CodePrefix;
  if (name.includes(query)) return Tier.NameContains;
  return Tier.None;
};

export const rankCountries = (
  list: readonly Country[],
  query: string,
  marketCode?: string | null,
): Country[] => {
  const wanted = normalizeSearch(query);
  const position = new Map(list.map((item, index) => [item.code, index]));
  const pin = (country: Country) => (country.code === marketCode ? 0 : 1);
  const byOrder = (a: Country, b: Country) =>
    pin(a) - pin(b) || (position.get(a.code) ?? 0) - (position.get(b.code) ?? 0);
  if (wanted === "") return [...list].sort(byOrder);
  return list
    .map((country) => ({ country, tier: tierOf(country, wanted) }))
    .filter((entry) => entry.tier !== Tier.None)
    .sort((a, b) => a.tier - b.tier || byOrder(a.country, b.country))
    .map((entry) => entry.country);
};

const DIAL_QUERY = /^\+?\d+$/;

export const rankDialCountries = <T extends Country & { dial: string }>(
  list: readonly T[],
  query: string,
  marketCode?: string | null,
): T[] => {
  const wanted = query.trim().replace(/[\s-]+/g, "");
  if (!DIAL_QUERY.test(wanted)) return rankCountries(list, query, marketCode) as T[];
  const digits = wanted.replace(/^\+/, "");
  const position = new Map(list.map((item, index) => [item.code, index]));
  const exact = (item: T) => (item.dial.slice(1) === digits ? 0 : 1);
  return list
    .filter((item) => item.dial.slice(1).startsWith(digits))
    .sort(
      (a, b) =>
        exact(a) - exact(b) ||
        (a.code === marketCode ? 0 : 1) - (b.code === marketCode ? 0 : 1) ||
        (position.get(a.code) ?? 0) - (position.get(b.code) ?? 0),
    );
};
