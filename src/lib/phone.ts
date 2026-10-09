import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/min";

/**
 * Phone numbers of an international business: stored in the international format (`+351912345678`)
 * together with the country the person chose, shown and typed in the national format of that
 * country. The rules (calling codes, lengths, grouping) come from libphonenumber-js.
 */

/** Where most customers are; the country offered when nothing says otherwise. */
export const DEFAULT_PHONE_COUNTRY: CountryCode = "PT";

/** Countries listed first in the picker, before the rest in alphabetical order. */
const FIRST_COUNTRIES: CountryCode[] = ["PT", "BR"];

export type PhoneCountry = {
  code: CountryCode;
  name: string;
  /** Calling code with the plus sign: `+351`. */
  dial: string;
  flag: string;
};

/** The flag emoji of a country: its two letters as regional indicator symbols. */
const flagOf = (code: string) =>
  String.fromCodePoint(...[...code].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));

let countries: PhoneCountry[] | null = null;

/** Every country with a calling code, Portugal and Brazil first. Built once. */
export const phoneCountries = (): PhoneCountry[] => {
  if (countries) return countries;
  const names = new Intl.DisplayNames(["pt-BR"], { type: "region" });
  const all = getCountries().map((code) => ({
    code,
    name: names.of(code) ?? code,
    dial: `+${getCountryCallingCode(code)}`,
    flag: flagOf(code),
  }));
  const first = FIRST_COUNTRIES.flatMap((code) => all.filter((item) => item.code === code));
  const rest = all
    .filter((item) => !FIRST_COUNTRIES.includes(item.code))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  countries = [...first, ...rest];
  return countries;
};

export const isPhoneCountry = (value: string | null | undefined): value is CountryCode =>
  !!value && getCountries().includes(value as CountryCode);

/**
 * A stored number as the form works with it: the international number and its country. Numbers
 * saved before countries existed (`912 345 678`, `+351 912 345 678`) are read with the given
 * country, or the default one, and written back in the international format.
 */
export const splitPhone = (
  value: string | null | undefined,
  country?: string | null,
): { phone: string; country: CountryCode } => {
  const fallback = isPhoneCountry(country) ? country : DEFAULT_PHONE_COUNTRY;
  const text = (value ?? "").trim();
  if (text === "") return { phone: "", country: fallback };
  const parsed = parsePhoneNumberFromString(text, fallback);
  if (!parsed) return { phone: text, country: fallback };
  return { phone: parsed.number, country: parsed.country ?? fallback };
};

/** The digits typed after the country code, formatted as that country writes them (`912 345 678`). */
export const nationalPhone = (phone: string, country: CountryCode) => {
  const calling = `+${getCountryCallingCode(country)}`;
  const rest = phone.startsWith(calling) ? phone.slice(calling.length) : phone.replace(/^\+/, "");
  return new AsYouType(country).input(rest.replace(/\D/g, ""));
};

/** The international number for what was typed in the national format; empty when nothing was typed. */
export const buildPhone = (typed: string, country: CountryCode) => {
  const digits = typed.replace(/\D/g, "").slice(0, 15);
  return digits === "" ? "" : `+${getCountryCallingCode(country)}${digits}`;
};

/** A number for reading in lists: `+351 912 345 678`; anything that cannot be parsed is shown as it is. */
export const formatPhone = (phone: string | null | undefined) => {
  if (!phone) return "";
  return parsePhoneNumberFromString(phone)?.formatInternational() ?? phone;
};

/** Whether an international number is a plausible number for some country. Other formats pass. */
export const isPlausiblePhone = (phone: string) =>
  !phone.startsWith("+") || (parsePhoneNumberFromString(phone)?.isPossible() ?? false);
