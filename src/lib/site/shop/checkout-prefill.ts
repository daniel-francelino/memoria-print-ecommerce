import type {
  AccountAddress,
  AccountAddressesOutcome,
} from "@/lib/site/shop/account/account-addresses-types";
import {
  ADDRESS_NAME_MAX,
  composeRecipientName,
  type RecipientNames,
} from "@/lib/shared/address/recipient-rules";
import { getCountryCallingCode, parsePhoneNumberFromString } from "libphonenumber-js/min";
import { isPhoneCountry } from "@/lib/shared/phone";
import {
  accountProfileInputSchema,
  type AccountProfile,
} from "@/lib/site/shop/account/account-profile-types";
import type { CheckoutFieldKey } from "@/lib/site/shop/shop-texts";

export type CheckoutPrefillValues = Pick<
  Record<CheckoutFieldKey, string>,
  "line1" | "line2" | "postalCode" | "city" | "region"
>;

export const prefillValuesOf = (address: AccountAddress): CheckoutPrefillValues => ({
  line1: address.line1,
  line2: address.line2 ?? "",
  postalCode: address.postalCode,
  city: address.city,
  region: address.region ?? "",
});

const nameFits = (value: string): boolean => {
  const text = value.trim();
  return text !== "" && text.length <= ADDRESS_NAME_MAX;
};

export const recipientNamesOf = (profile: AccountProfile): RecipientNames => ({
  firstName: profile.firstName ?? "",
  lastName: profile.lastName ?? "",
});

export const hasProfileNames = (profile: AccountProfile): boolean => {
  const names = recipientNamesOf(profile);
  return nameFits(names.firstName) && nameFits(names.lastName);
};

export const shouldHideRecipientFields = (profile: AccountProfile, edited: boolean): boolean =>
  !edited && hasProfileNames(profile);

export const recipientLabelOf = (names: RecipientNames): string =>
  nameFits(names.firstName) && nameFits(names.lastName) ? composeRecipientName(names) : "";

export const prefillCandidates = (
  addresses: readonly AccountAddress[],
  country: string,
): AccountAddress[] =>
  addresses.filter((address) => address.country.toUpperCase() === country.toUpperCase());

export const prefillLoad = async (
  list: () => Promise<AccountAddressesOutcome>,
): Promise<AccountAddress[]> => {
  try {
    const result = await list();
    return result.ok ? result.items : [];
  } catch {
    return [];
  }
};

export const defaultAddressOf = (candidates: readonly AccountAddress[]): AccountAddress | null =>
  candidates.find((address) => address.isDefault) ?? candidates[0] ?? null;

export const prefillOnlyOtherCountries = (
  addresses: readonly AccountAddress[],
  country: string,
): boolean => addresses.length > 0 && prefillCandidates(addresses, country).length === 0;

export const EMPTY_PROFILE: AccountProfile = {
  firstName: null,
  lastName: null,
  phone: null,
  phoneCountry: null,
};

const NAME_NORMALIZATION = "NFC";
const SCHEMA_PROBE_VERSION = 1;

export const shouldOfferProfileSave = (profile: AccountProfile, hasHandler: boolean): boolean =>
  (!hasProfileNames(profile) || profile.phone === null) && hasHandler;

type PhonePart = Pick<AccountProfile, "phone" | "phoneCountry">;

const NO_PHONE: PhonePart = { phone: null, phoneCountry: null };

const phonePartOf = (raw: string, market: string): PhonePart => {
  const text = raw.trim();
  if (text === "") return NO_PHONE;
  const upper = market.toUpperCase();
  const fallback = isPhoneCountry(upper) ? upper : undefined;
  const parsed = parsePhoneNumberFromString(text, fallback);
  if (!parsed?.isPossible()) return NO_PHONE;
  const sameCalling = !!fallback && parsed.countryCallingCode === getCountryCallingCode(fallback);
  const country = parsed.country ?? (sameCalling ? fallback : undefined);
  return country ? { phone: parsed.number, phoneCountry: country } : NO_PHONE;
};

type NamePart = Pick<AccountProfile, "firstName" | "lastName">;

const validProfile = (names: NamePart, part: PhonePart): AccountProfile | null => {
  const result = accountProfileInputSchema.safeParse({
    ...names,
    ...part,
    version: SCHEMA_PROBE_VERSION,
  });
  if (!result.success) return null;
  const { firstName, lastName, phone, phoneCountry } = result.data;
  return { firstName, lastName, phone, phoneCountry };
};

export const isPhoneValid = (phone: string, country: string): boolean =>
  phone === "" ||
  accountProfileInputSchema.safeParse({
    firstName: null,
    lastName: null,
    phone,
    phoneCountry: country,
    version: SCHEMA_PROBE_VERSION,
  }).success;

export const profileSaveOf = (
  values: { firstName: string; lastName: string; phone: string },
  profile: AccountProfile,
  market: string,
): AccountProfile | null => {
  const typed = (value: string) => value.normalize(NAME_NORMALIZATION).trim() || null;
  const namesToSave: NamePart | null = hasProfileNames(profile)
    ? null
    : { firstName: typed(values.firstName), lastName: typed(values.lastName) };
  const savedNames: NamePart = { firstName: profile.firstName, lastName: profile.lastName };
  const phoneToSave = profile.phone === null ? phonePartOf(values.phone, market) : NO_PHONE;
  const savedPhone: PhonePart = { phone: profile.phone, phoneCountry: profile.phoneCountry };
  const merged = (part: PhonePart) =>
    validProfile(namesToSave ?? savedNames, profile.phone === null ? part : savedPhone);
  const next = merged(phoneToSave) ?? (namesToSave === null ? null : merged(NO_PHONE));
  const changed =
    next &&
    (next.firstName !== profile.firstName ||
      next.lastName !== profile.lastName ||
      next.phone !== profile.phone);
  return changed ? next : null;
};
