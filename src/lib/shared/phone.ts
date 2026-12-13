import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/min";
import { countryList, type Country } from "./countries";

export const DEFAULT_PHONE_COUNTRY: CountryCode = "PT";

export type PhoneCountry = Country & {
  dial: string;
};

let countries: PhoneCountry[] | null = null;

export const phoneCountries = (): PhoneCountry[] => {
  countries ??= countryList().map((item) => ({
    ...item,
    dial: `+${getCountryCallingCode(item.code)}`,
  }));
  return countries;
};

export const isPhoneCountry = (value: string | null | undefined): value is CountryCode =>
  !!value && getCountries().includes(value as CountryCode);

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

export const nationalPhone = (phone: string, country: CountryCode) => {
  const calling = `+${getCountryCallingCode(country)}`;
  const rest = phone.startsWith(calling) ? phone.slice(calling.length) : phone.replace(/^\+/, "");
  return new AsYouType(country).input(rest.replace(/\D/g, ""));
};

export const buildPhone = (typed: string, country: CountryCode) => {
  const digits = typed.replace(/\D/g, "").slice(0, 15);
  return digits === "" ? "" : `+${getCountryCallingCode(country)}${digits}`;
};

export const formatPhone = (phone: string | null | undefined) => {
  if (!phone) return "";
  return parsePhoneNumberFromString(phone)?.formatInternational() ?? phone;
};

export const isPlausiblePhone = (phone: string) =>
  !phone.startsWith("+") || (parsePhoneNumberFromString(phone)?.isPossible() ?? false);

export const phoneMatchesCountry = (phone: string, country: string) => {
  if (!isPhoneCountry(country)) return false;
  const parsed = parsePhoneNumberFromString(phone);
  return !!parsed && parsed.countryCallingCode === getCountryCallingCode(country);
};
