import type {
  AccountAddress,
  AccountAddressesOutcome,
} from "@/lib/site/shop/account/account-addresses-types";
import type { CheckoutFieldKey } from "@/lib/site/shop/shop-texts";

export type CheckoutPrefillValues = Pick<
  Record<CheckoutFieldKey, string>,
  "name" | "line1" | "line2" | "postalCode" | "city" | "region"
>;

export const prefillValuesOf = (address: AccountAddress): CheckoutPrefillValues => ({
  name: address.name,
  line1: address.line1,
  line2: address.line2 ?? "",
  postalCode: address.postalCode,
  city: address.city,
  region: address.region ?? "",
});

const PREFILL_FIELDS: readonly CheckoutFieldKey[] = [
  "name",
  "line1",
  "line2",
  "postalCode",
  "city",
  "region",
];

export const pickAddress = <V extends Record<CheckoutFieldKey, string>>(
  values: V,
  candidates: readonly AccountAddress[],
  id: string,
): { picked: string; values: V } => {
  const address = candidates.find((item) => item.id === id);
  return address
    ? { picked: id, values: { ...values, ...prefillValuesOf(address) } }
    : { picked: "", values };
};

export const pickedAfterEdit = (picked: string, field: CheckoutFieldKey): string =>
  PREFILL_FIELDS.includes(field) ? "" : picked;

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

export const prefillTitleOf = (address: AccountAddress): string =>
  [address.label ?? address.name, address.line1, address.city].filter((part) => part).join(" · ");

export const prefillLabelOf = (address: AccountAddress): string => address.label ?? address.name;

export const prefillOnlyOtherCountries = (
  addresses: readonly AccountAddress[],
  country: string,
): boolean => addresses.length > 0 && prefillCandidates(addresses, country).length === 0;
