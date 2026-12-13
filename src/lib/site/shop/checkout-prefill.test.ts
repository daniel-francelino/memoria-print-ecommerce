import { describe, expect, it } from "vitest";
import type { AccountAddress } from "@/lib/site/shop/account/account-addresses-types";
import {
  defaultAddressOf,
  prefillCandidates,
  prefillOnlyOtherCountries,
  prefillLoad,
  prefillValuesOf,
  isPhoneValid,
  hasProfileNames,
  recipientLabelOf,
  recipientNamesOf,
  profileSaveOf,
  shouldHideRecipientFields,
  shouldOfferProfileSave,
  EMPTY_PROFILE,
} from "@/lib/site/shop/checkout-prefill";
import { checkoutShipToSchema } from "@/lib/site/shop/checkout-types";

const address: AccountAddress = {
  id: "11111111-1111-4111-8111-111111111111",
  label: "Casa",
  line1: "Rua das Flores 10",
  line2: null,
  city: "Porto",
  region: null,
  postalCode: "4000-001",
  country: "PT",
  version: 1,
  isDefault: false,
};

describe("prefillValuesOf", () => {
  it("maps an address to form values with empty strings for nulls", () => {
    expect(prefillValuesOf(address)).toEqual({
      line1: "Rua das Flores 10",
      line2: "",
      postalCode: "4000-001",
      city: "Porto",
      region: "",
    });
  });

  it("never carries id, label, version or country", () => {
    const keys = Object.keys(prefillValuesOf({ ...address, line2: "3.º Esq", region: "Porto" }));
    expect(keys.sort()).toEqual(["city", "line1", "line2", "postalCode", "region"]);
  });

  it("produces values the checkout ship-to schema accepts", () => {
    const values = prefillValuesOf(address);
    const parsed = checkoutShipToSchema.safeParse({
      ...values,
      firstName: "Ana",
      lastName: "Silva",
      line2: values.line2 || undefined,
      region: values.region || undefined,
      country: address.country,
    });
    expect(parsed.success).toBe(true);
  });
});

describe("prefillCandidates", () => {
  it("keeps only addresses of the cart destination country", () => {
    const other = { ...address, id: "22222222-2222-4222-8222-222222222222", country: "ES" };
    expect(prefillCandidates([address, other], "pt")).toEqual([address]);
    expect(prefillCandidates([address, other], "FR")).toEqual([]);
  });
});

describe("defaultAddressOf", () => {
  const second = { ...address, id: "22222222-2222-4222-8222-222222222222", isDefault: true };

  it("prefers the address flagged as default", () => {
    expect(defaultAddressOf([address, second])).toBe(second);
  });

  it("falls back to the first address when none is flagged", () => {
    expect(defaultAddressOf([address, { ...second, isDefault: false }])).toBe(address);
  });

  it("is null without addresses", () => {
    expect(defaultAddressOf([])).toBeNull();
  });
});

describe("prefillLoad", () => {
  it("returns the items on success", async () => {
    expect(await prefillLoad(async () => ({ ok: true, items: [address] }))).toEqual([address]);
  });

  it("degrades to an empty list on a refused outcome", async () => {
    expect(await prefillLoad(async () => ({ ok: false, message: "x" }))).toEqual([]);
  });

  it("degrades to an empty list when the call throws", async () => {
    expect(
      await prefillLoad(async () => {
        throw new Error("network");
      }),
    ).toEqual([]);
  });
});

describe("prefillOnlyOtherCountries", () => {
  const other = { ...address, id: "22222222-2222-4222-8222-222222222222", country: "ES" };

  it("is true when addresses exist but none match the country", () => {
    expect(prefillOnlyOtherCountries([other], "PT")).toBe(true);
  });

  it("is false for guests with no saved addresses", () => {
    expect(prefillOnlyOtherCountries([], "PT")).toBe(false);
  });

  it("is false when at least one address matches", () => {
    expect(prefillOnlyOtherCountries([address, other], "pt")).toBe(false);
  });
});

const NAMED = { firstName: "Ana", lastName: "Silva", phone: null, phoneCountry: null };

describe("recipientNamesOf", () => {
  it("takes the names from the profile", () => {
    expect(recipientNamesOf(NAMED)).toEqual({ firstName: "Ana", lastName: "Silva" });
    expect(recipientNamesOf(EMPTY_PROFILE)).toEqual({ firstName: "", lastName: "" });
  });

  it("labels the recipient only when both names are filled", () => {
    expect(recipientLabelOf({ firstName: "Ana", lastName: "" })).toBe("");
    expect(recipientLabelOf({ firstName: "Ana", lastName: "Silva" })).toBe("Ana Silva");
  });
});

describe("shouldHideRecipientFields", () => {
  it("hides the names when the profile has both, whatever the address", () => {
    expect(hasProfileNames(NAMED)).toBe(true);
    expect(shouldHideRecipientFields(NAMED, false)).toBe(true);
  });

  it("shows the names for a guest, a one-word legacy name, while editing, or too long", () => {
    expect(shouldHideRecipientFields(EMPTY_PROFILE, false)).toBe(false);
    expect(shouldHideRecipientFields({ ...NAMED, lastName: null }, false)).toBe(false);
    expect(shouldHideRecipientFields({ ...NAMED, lastName: " " }, false)).toBe(false);
    expect(shouldHideRecipientFields({ ...NAMED, lastName: "S".repeat(26) }, false)).toBe(false);
    expect(shouldHideRecipientFields(NAMED, true)).toBe(false);
  });
});

describe("isPhoneValid", () => {
  it("accepts empty and matching numbers and rejects the rest", () => {
    expect(isPhoneValid("", "PT")).toBe(true);
    expect(isPhoneValid("+351912345678", "PT")).toBe(true);
    expect(isPhoneValid("+351912345678", "ES")).toBe(false);
    expect(isPhoneValid("+3519", "PT")).toBe(false);
  });
});

describe("profileSaveOf", () => {
  const empty = EMPTY_PROFILE;
  const legacy = { ...empty, firstName: "Ana" };
  const typed = (firstName: string, lastName: string, phone: string) => ({
    firstName,
    lastName,
    phone,
  });
  const onlyNames = { firstName: "Ana", lastName: "Silva", phone: null, phoneCountry: null };

  it("saves trimmed NFC names and a matching phone", () => {
    expect(profileSaveOf(typed(" Jose\u0301 ", " Silva ", "+351912345678"), empty, "pt")).toEqual({
      firstName: "Jos\u00E9",
      lastName: "Silva",
      phone: "+351912345678",
      phoneCountry: "PT",
    });
  });

  it("derives the country from the number or the market", () => {
    expect(profileSaveOf(typed("Ana", "Silva", "+351 912 345 678"), empty, "ES")).toMatchObject({
      phone: "+351912345678",
      phoneCountry: "PT",
    });
    expect(profileSaveOf(typed("Ana", "Silva", "+34612345678"), empty, "PT")).toMatchObject({
      phoneCountry: "ES",
    });
    expect(profileSaveOf(typed("Ana", "Silva", "912345678"), empty, "PT")).toMatchObject({
      phone: "+351912345678",
      phoneCountry: "PT",
    });
  });

  it("keeps only the names for invalid, empty or country-less numbers", () => {
    expect(profileSaveOf(typed("Ana", "Silva", "+3519"), empty, "PT")).toEqual(onlyNames);
    expect(profileSaveOf(typed("Ana", "Silva", "  "), empty, "PT")).toEqual(onlyNames);
    expect(profileSaveOf(typed("Ana", "Silva", "912345678"), empty, "XX")).toEqual(onlyNames);
  });

  it("does not blow up with an invalid market", () => {
    expect(() => profileSaveOf(typed("Ana", "Silva", "1"), empty, "")).not.toThrow();
  });

  it("completes a legacy one-word name with the typed last name", () => {
    expect(profileSaveOf(typed("Ana", "Silva", ""), legacy, "PT")).toEqual(onlyNames);
  });

  it("saves only the phone when the names are blank", () => {
    expect(profileSaveOf(typed("  ", "", "+351912345678"), empty, "PT")).toEqual({
      firstName: null,
      lastName: null,
      phone: "+351912345678",
      phoneCountry: "PT",
    });
  });

  it("never overwrites saved names or a saved phone", () => {
    const full = { ...onlyNames, phone: "+351912345678", phoneCountry: "PT" };
    expect(profileSaveOf(typed("Bia", "Costa", "+34612345678"), full, "PT")).toBeNull();
    expect(profileSaveOf(typed("Bia", "Costa", "+351912345678"), onlyNames, "PT")).toEqual({
      ...onlyNames,
      phone: "+351912345678",
      phoneCountry: "PT",
    });
  });

  it("returns null for invalid or too long names", () => {
    expect(profileSaveOf(typed("Ana\u202E", "Silva", ""), empty, "PT")).toBeNull();
    expect(profileSaveOf(typed("a".repeat(26), "Silva", ""), empty, "PT")).toBeNull();
  });

  it("does not save when nothing is missing or entered", () => {
    expect(profileSaveOf(typed("Bia", "Costa", ""), onlyNames, "PT")).toBeNull();
  });
});

describe("shouldOfferProfileSave", () => {
  it("offers when a name or the phone is missing and there is a handler", () => {
    const full = { ...NAMED, phone: "+351912345678", phoneCountry: "PT" };
    expect(shouldOfferProfileSave(EMPTY_PROFILE, true)).toBe(true);
    expect(shouldOfferProfileSave(EMPTY_PROFILE, false)).toBe(false);
    expect(shouldOfferProfileSave({ ...full, lastName: null }, true)).toBe(true);
    expect(shouldOfferProfileSave(NAMED, true)).toBe(true);
    expect(shouldOfferProfileSave(full, true)).toBe(false);
  });
});
