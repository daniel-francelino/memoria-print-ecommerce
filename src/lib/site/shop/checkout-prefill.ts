import type {
  AccountAddress,
  AccountAddressesOutcome,
} from "@/lib/site/shop/account/account-addresses-types";
import {
  ADDRESS_NAME_MAX,
  composeRecipientName,
  splitRecipientName,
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

export const hasRecipientNames = (address: AccountAddress | null): boolean =>
  Boolean(address?.firstName?.trim() && address.lastName?.trim());

export const recipientNamesOf = (
  address: AccountAddress | null,
  profile: AccountProfile,
): RecipientNames => {
  if (address && hasRecipientNames(address)) {
    return { firstName: address.firstName ?? "", lastName: address.lastName ?? "" };
  }
  return splitRecipientName(address?.name ?? profile.name ?? "");
};

const nameFits = (value: string): boolean => {
  const text = value.trim();
  return text !== "" && text.length <= ADDRESS_NAME_MAX;
};

export const shouldHideRecipientFields = (
  selected: AccountAddress | null,
  names: RecipientNames,
  edited: boolean,
): boolean => selected !== null && !edited && nameFits(names.firstName) && nameFits(names.lastName);

export const profileNameFromRecipient = (names: RecipientNames): string =>
  names.firstName.trim() && names.lastName.trim() ? composeRecipientName(names) : "";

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

export const EMPTY_PROFILE: AccountProfile = { name: null, phone: null, phoneCountry: null };

const NAME_NORMALIZATION = "NFC";
const SCHEMA_PROBE_VERSION = 1;

export const shouldOfferProfileSave = (profile: AccountProfile, hasHandler: boolean): boolean =>
  (profile.name === null || profile.phone === null) && hasHandler;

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

const validProfile = (name: string | null, part: PhonePart): AccountProfile | null => {
  const result = accountProfileInputSchema.safeParse({
    name,
    ...part,
    version: SCHEMA_PROBE_VERSION,
  });
  if (!result.success) return null;
  const { name: cleanName, phone, phoneCountry } = result.data;
  return { name: cleanName, phone, phoneCountry };
};

export const isPhoneValid = (phone: string, country: string): boolean =>
  phone === "" ||
  accountProfileInputSchema.safeParse({
    name: null,
    phone,
    phoneCountry: country,
    version: SCHEMA_PROBE_VERSION,
  }).success;

export const profileSaveOf = (
  values: { name: string; phone: string },
  profile: AccountProfile,
  market: string,
): AccountProfile | null => {
  const typedName = values.name.normalize(NAME_NORMALIZATION).trim();
  const nameToSave = profile.name === null && typedName !== "" ? typedName : null;
  const phoneToSave = profile.phone === null ? phonePartOf(values.phone, market) : NO_PHONE;
  const savedPhone: PhonePart = { phone: profile.phone, phoneCountry: profile.phoneCountry };
  const merged = (part: PhonePart) =>
    validProfile(nameToSave ?? profile.name, profile.phone === null ? part : savedPhone);
  const next = merged(phoneToSave) ?? (nameToSave === null ? null : merged(NO_PHONE));
  const changed = next && (next.name !== profile.name || next.phone !== profile.phone);
  return changed ? next : null;
};
