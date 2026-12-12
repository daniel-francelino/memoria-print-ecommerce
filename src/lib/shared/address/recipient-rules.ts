export const ADDRESS_NAME_MAX = 25;
export const ADDRESS_LINE_MAX = 35;
export const ADDRESS_CITY_MAX = 30;
export const ADDRESS_POSTAL_MAX = 15;
export const ADDRESS_REGION_MAX = 35;
export const ADDRESS_PHONE_MAX = 25;

export const REGION_REQUIRED_ISSUE = "region_required";

const REGION_REQUIRED_COUNTRIES: ReadonlySet<string> = new Set(["AU", "CA", "US"]);
const NAME_SEPARATOR = " ";
const WHITESPACE = /\s+/;

export const isRegionRequired = (country: string | null | undefined): boolean =>
  REGION_REQUIRED_COUNTRIES.has((country ?? "").trim().toUpperCase());

export type RecipientNames = { firstName: string; lastName: string };

export const composeRecipientName = (names: RecipientNames): string =>
  `${names.firstName.trim()}${NAME_SEPARATOR}${names.lastName.trim()}`;

export const splitRecipientName = (name: string): RecipientNames => {
  const trimmed = name.trim();
  const at = trimmed.search(WHITESPACE);
  if (at < 0) return { firstName: trimmed, lastName: "" };
  return { firstName: trimmed.slice(0, at), lastName: trimmed.slice(at).trim() };
};
