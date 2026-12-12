import { describe, expect, it } from "vitest";
import type { AccountAddress } from "@/lib/site/shop/account/account-addresses-types";
import {
  defaultAddressOf,
  prefillCandidates,
  prefillOnlyOtherCountries,
  prefillLoad,
  prefillValuesOf,
  isPhoneValid,
  profileNameFromRecipient,
  recipientNamesOf,
  hasRecipientNames,
  profileSaveOf,
  shouldHideRecipientFields,
  shouldOfferProfileSave,
  EMPTY_PROFILE,
} from "@/lib/site/shop/checkout-prefill";
import { checkoutShipToSchema } from "@/lib/site/shop/checkout-types";

const address: AccountAddress = {
  id: "11111111-1111-4111-8111-111111111111",
  label: "Casa",
  name: "Ana Silva",
  firstName: "Ana",
  lastName: "Silva",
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
      firstName: address.firstName,
      lastName: address.lastName,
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

describe("recipientNamesOf", () => {
  const profile = { name: "Rui Pedro Costa", phone: null, phoneCountry: null };
  const none = { name: null, phone: null, phoneCountry: null };

  it("uses the saved first and last name when both exist", () => {
    expect(recipientNamesOf(address, profile)).toEqual({ firstName: "Ana", lastName: "Silva" });
    expect(hasRecipientNames(address)).toBe(true);
  });

  it("splits a legacy single name on the first space for prefill only", () => {
    const legacy = { ...address, firstName: null, lastName: null, name: "Ana Maria Silva" };
    expect(recipientNamesOf(legacy, none)).toEqual({ firstName: "Ana", lastName: "Maria Silva" });
    expect(hasRecipientNames(legacy)).toBe(false);
  });

  it("falls back to the profile name and then to empty fields", () => {
    expect(recipientNamesOf(null, profile)).toEqual({ firstName: "Rui", lastName: "Pedro Costa" });
    expect(recipientNamesOf(null, none)).toEqual({ firstName: "", lastName: "" });
  });

  it("offers a profile name only when both names are filled", () => {
    expect(profileNameFromRecipient({ firstName: "Ana", lastName: "" })).toBe("");
    expect(profileNameFromRecipient({ firstName: "Ana", lastName: "Silva" })).toBe("Ana Silva");
  });
});

describe("shouldHideRecipientFields", () => {
  const full = { firstName: "Ana", lastName: "Silva" };

  it("hides the names for a saved address with both names filled", () => {
    expect(shouldHideRecipientFields(address, full, false)).toBe(true);
  });

  it("hides the names for a legacy address once split into both names", () => {
    const legacy = { ...address, firstName: null, lastName: null, name: "Ana Silva" };
    expect(shouldHideRecipientFields(legacy, recipientNamesOf(legacy, EMPTY_PROFILE), false)).toBe(
      true,
    );
  });

  it("shows the names without a saved address, while editing, or when incomplete", () => {
    expect(shouldHideRecipientFields(null, full, false)).toBe(false);
    expect(shouldHideRecipientFields(address, full, true)).toBe(false);
    expect(shouldHideRecipientFields(address, { firstName: "Ana", lastName: " " }, false)).toBe(
      false,
    );
    expect(
      shouldHideRecipientFields(address, { firstName: "Ana", lastName: "S".repeat(26) }, false),
    ).toBe(false);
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
  const empty = { name: null, phone: null, phoneCountry: null };
  const filled = { name: "Ana", phone: null, phoneCountry: null };
  const onlyName = { name: "Ana", phone: null, phoneCountry: null };

  it("saves a trimmed NFC name and a matching phone", () => {
    expect(profileSaveOf({ name: " Jose\u0301 ", phone: "+351912345678" }, empty, "pt")).toEqual({
      name: "Jos\u00E9",
      phone: "+351912345678",
      phoneCountry: "PT",
    });
  });

  it("derives the country from the number itself", () => {
    expect(profileSaveOf({ name: "Ana", phone: "+351 912 345 678" }, empty, "ES")).toEqual({
      name: "Ana",
      phone: "+351912345678",
      phoneCountry: "PT",
    });
    expect(profileSaveOf({ name: "Ana", phone: "+34612345678" }, empty, "PT")).toEqual({
      name: "Ana",
      phone: "+34612345678",
      phoneCountry: "ES",
    });
  });

  it("uses the market as default for national numbers", () => {
    expect(profileSaveOf({ name: "Ana", phone: "912345678" }, empty, "PT")).toEqual({
      name: "Ana",
      phone: "+351912345678",
      phoneCountry: "PT",
    });
  });

  it("keeps only the name for invalid, empty or country-less numbers", () => {
    expect(profileSaveOf({ name: "Ana", phone: "+3519" }, empty, "PT")).toEqual(onlyName);
    expect(profileSaveOf({ name: "Ana", phone: "  " }, empty, "PT")).toEqual(onlyName);
    expect(profileSaveOf({ name: "Ana", phone: "912345678" }, empty, "XX")).toEqual(onlyName);
    expect(profileSaveOf({ name: "Ana", phone: "+800 1234 5678" }, empty, "PT")).toEqual(onlyName);
  });

  it("does not blow up with an invalid market", () => {
    expect(profileSaveOf({ name: "Ana", phone: "+351912345678" }, empty, "XX")).toEqual({
      name: "Ana",
      phone: "+351912345678",
      phoneCountry: "PT",
    });
    expect(() => profileSaveOf({ name: "Ana", phone: "1" }, empty, "")).not.toThrow();
  });

  it("saves only the phone when the name is blank", () => {
    expect(profileSaveOf({ name: "   ", phone: "+351912345678" }, empty, "PT")).toEqual({
      name: null,
      phone: "+351912345678",
      phoneCountry: "PT",
    });
  });

  it("saves only the missing phone and keeps the saved name", () => {
    expect(profileSaveOf({ name: "Bia", phone: "+351912345678" }, filled, "PT")).toEqual({
      name: "Ana",
      phone: "+351912345678",
      phoneCountry: "PT",
    });
  });

  it("never overwrites a saved phone", () => {
    const full = { name: "Ana", phone: "+351912345678", phoneCountry: "PT" };
    expect(profileSaveOf({ name: "Bia", phone: "+34612345678" }, full, "PT")).toBeNull();
  });

  it("returns null for invalid or too long names", () => {
    expect(profileSaveOf({ name: "Ana\u202E", phone: "" }, empty, "PT")).toBeNull();
    expect(profileSaveOf({ name: "a".repeat(121), phone: "" }, empty, "PT")).toBeNull();
  });

  it("does not save when nothing is missing or entered", () => {
    expect(profileSaveOf({ name: "Bia", phone: "" }, filled, "PT")).toBeNull();
  });
});

describe("shouldOfferProfileSave", () => {
  it("offers when the name or phone is missing and there is a handler", () => {
    const empty = { name: null, phone: null, phoneCountry: null };
    const full = { name: "Ana", phone: "+351912345678", phoneCountry: "PT" };
    expect(shouldOfferProfileSave(empty, true)).toBe(true);
    expect(shouldOfferProfileSave(empty, false)).toBe(false);
    expect(shouldOfferProfileSave({ ...empty, name: "Ana" }, true)).toBe(true);
    expect(shouldOfferProfileSave(full, true)).toBe(false);
  });
});
