import {
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js/min";
import {
  buildPhone,
  DEFAULT_PHONE_COUNTRY,
  isPhoneCountry,
  nationalPhone,
} from "@/lib/shared/phone";
import {
  accountProfileInputSchema,
  type AccountProfile,
  type AccountProfileInput,
  type AccountProfileOutcome,
} from "@/lib/site/shop/account/account-profile-types";
import type { AccountSessionView } from "@/lib/site/shop/account/account-types";

export const ProfileField = {
  FirstName: "firstName",
  LastName: "lastName",
  Phone: "phone",
} as const;
export type ProfileField = (typeof ProfileField)[keyof typeof ProfileField];

export const ProfileIssue = {
  NameTooLong: "name_too_long",
  NameInvalid: "name_invalid",
  PhoneInvalid: "phone_invalid",
} as const;
export type ProfileIssue = (typeof ProfileIssue)[keyof typeof ProfileIssue];

export type ProfileFormValues = {
  firstName: string;
  lastName: string;
  national: string;
  country: CountryCode;
};

export type ProfileErrors = Partial<Record<ProfileField, ProfileIssue>>;

export type ProfileParse =
  { ok: true; input: AccountProfileInput } | { ok: false; errors: ProfileErrors };

const ISSUE_OF_MESSAGE: Record<string, ProfileIssue> = {
  name_too_long: ProfileIssue.NameTooLong,
  invalid_characters: ProfileIssue.NameInvalid,
  name_without_letter: ProfileIssue.NameInvalid,
  last_name_needs_first: ProfileIssue.NameInvalid,
  invalid_phone: ProfileIssue.PhoneInvalid,
  phone_country_mismatch: ProfileIssue.PhoneInvalid,
  phone_country_pair: ProfileIssue.PhoneInvalid,
  invalid_country: ProfileIssue.PhoneInvalid,
};

const FIELD_OF_PATH: Record<string, ProfileField> = {
  firstName: ProfileField.FirstName,
  lastName: ProfileField.LastName,
  phone: ProfileField.Phone,
  phoneCountry: ProfileField.Phone,
};

export const PROFILE_FIELD_ORDER: readonly ProfileField[] = [
  ProfileField.FirstName,
  ProfileField.LastName,
  ProfileField.Phone,
];

export const initialProfileValues = (
  profile: AccountProfile,
  marketCountry?: string | null,
): ProfileFormValues => {
  const market = marketCountry?.toUpperCase();
  const fallback = isPhoneCountry(market) ? market : DEFAULT_PHONE_COUNTRY;
  const country = isPhoneCountry(profile.phoneCountry) ? profile.phoneCountry : fallback;
  return {
    firstName: profile.firstName ?? "",
    lastName: profile.lastName ?? "",
    national: profile.phone ? nationalPhone(profile.phone, country) : "",
    country,
  };
};

const NAME_NORMALIZATION = "NFC";

const normalizedName = (value: string) => value.normalize(NAME_NORMALIZATION).trim();

export const profilePayloadOf = (values: ProfileFormValues): AccountProfile => {
  const phone = buildPhone(values.national, values.country);
  const firstName = normalizedName(values.firstName);
  const lastName = normalizedName(values.lastName);
  return {
    firstName: firstName === "" ? null : firstName,
    lastName: lastName === "" ? null : lastName,
    phone: phone === "" ? null : phone,
    phoneCountry: phone === "" ? null : values.country,
  };
};

export const isProfileDirty = (values: ProfileFormValues, saved: AccountProfile): boolean => {
  const next = profilePayloadOf(values);
  const savedFirst = normalizedName(saved.firstName ?? "");
  const savedLast = normalizedName(saved.lastName ?? "");
  return (
    next.firstName !== (savedFirst === "" ? null : savedFirst) ||
    next.lastName !== (savedLast === "" ? null : savedLast) ||
    next.phone !== (saved.phone ?? null) ||
    next.phoneCountry !== (saved.phone ? saved.phoneCountry : null)
  );
};

export const parseProfileForm = (values: ProfileFormValues, version: number): ProfileParse => {
  const payload = profilePayloadOf(values);
  const parsed = accountProfileInputSchema.safeParse({ ...payload, version });
  if (parsed.success) return { ok: true, input: parsed.data };
  const errors: ProfileErrors = {};
  for (const issue of parsed.error.issues) {
    const field = FIELD_OF_PATH[String(issue.path[0])];
    const kind = ISSUE_OF_MESSAGE[issue.message];
    if (field && kind && !errors[field]) errors[field] = kind;
  }
  return { ok: false, errors };
};

export type PhoneEdit = { country: CountryCode; national: string };

const INTERNATIONAL_PREFIX = /^(\+|00)/;
const DOUBLE_ZERO = /^00/;

const formattedNational = (country: CountryCode, typed: string): string => {
  const digits = buildPhone(typed, country);
  return digits === "" ? "" : nationalPhone(digits, country);
};

export const changePhoneCountry = (national: string, next: CountryCode): PhoneEdit => ({
  country: next,
  national: formattedNational(next, national),
});

const internationalEdit = (text: string, country: CountryCode): PhoneEdit | null => {
  if (!INTERNATIONAL_PREFIX.test(text)) return null;
  const parsed = parsePhoneNumberFromString(text.replace(DOUBLE_ZERO, "+"));
  if (!parsed) return null;
  const sameCalling = parsed.countryCallingCode === getCountryCallingCode(country);
  const found = parsed.country ?? (sameCalling ? country : undefined);
  return found ? { country: found, national: nationalPhone(parsed.number, found) } : null;
};

export const changePhoneNational = (typed: string, country: CountryCode): PhoneEdit =>
  internationalEdit(typed.trim(), country) ?? {
    country,
    national: formattedNational(country, typed),
  };

export const applyProfileOutcome = (
  current: AccountSessionView | undefined,
  outcome: AccountProfileOutcome,
): AccountSessionView | undefined => {
  if (!current?.signedIn || !outcome.ok) return current;
  const { firstName, lastName } = outcome.profile;
  const name = firstName ? [firstName, lastName].filter(Boolean).join(" ") : null;
  return { ...current, version: outcome.version, ...outcome.profile, name };
};
