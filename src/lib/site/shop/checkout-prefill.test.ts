import { describe, expect, it } from "vitest";
import type { AccountAddress } from "@/lib/site/shop/account/account-addresses-types";
import {
  pickAddress,
  pickedAfterEdit,
  prefillCandidates,
  prefillLabelOf,
  prefillOnlyOtherCountries,
  prefillLoad,
  prefillTitleOf,
  prefillValuesOf,
  isPhoneValid,
  profileNameOf,
  profileSaveOf,
  shouldOfferProfileSave,
} from "@/lib/site/shop/checkout-prefill";
import type { CheckoutFieldKey } from "@/lib/site/shop/shop-texts";
import { checkoutShipToSchema } from "@/lib/site/shop/checkout-types";

const address: AccountAddress = {
  id: "11111111-1111-4111-8111-111111111111",
  label: "Casa",
  name: "Ana Silva",
  line1: "Rua das Flores 10",
  line2: null,
  city: "Porto",
  region: null,
  postalCode: "4000-001",
  country: "PT",
  version: 1,
  isDefault: false,
};

const emptyValues: Record<CheckoutFieldKey, string> = {
  name: "",
  line1: "",
  line2: "",
  postalCode: "",
  city: "",
  region: "",
};

describe("address without recipient name", () => {
  const nameless = { ...address, label: null, name: null };

  it("keeps the form name when the address has none", () => {
    const values = { ...emptyValues, name: "Ana Perfil" };
    const result = pickAddress(values, [nameless], nameless.id);
    expect(result.picked).toBe(nameless.id);
    expect(result.values.name).toBe("Ana Perfil");
    expect(result.values.line1).toBe(address.line1);
  });

  it("falls back to the line when there is no label or name", () => {
    expect(prefillLabelOf(nameless)).toBe("Rua das Flores 10");
    expect(prefillTitleOf(nameless)).toBe("Rua das Flores 10 · Porto");
  });
});

describe("prefillValuesOf", () => {
  it("maps an address to form values with empty strings for nulls", () => {
    expect(prefillValuesOf(address)).toEqual({
      name: "Ana Silva",
      line1: "Rua das Flores 10",
      line2: "",
      postalCode: "4000-001",
      city: "Porto",
      region: "",
    });
  });

  it("never carries id, label, version or country", () => {
    const keys = Object.keys(prefillValuesOf({ ...address, line2: "3.º Esq", region: "Porto" }));
    expect(keys.sort()).toEqual(["city", "line1", "line2", "name", "postalCode", "region"]);
  });

  it("produces values the checkout ship-to schema accepts", () => {
    const values = prefillValuesOf(address);
    const parsed = checkoutShipToSchema.safeParse({
      ...values,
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

describe("pickAddress", () => {
  it("fills the address fields and keeps email and phone", () => {
    const result = pickAddress(emptyValues, [address], address.id);
    expect(result.picked).toBe(address.id);
    expect(result.values).toEqual({ ...emptyValues, ...prefillValuesOf(address) });
  });

  it("returns the default option and untouched values for an unknown id", () => {
    expect(pickAddress(emptyValues, [address], "")).toEqual({ picked: "", values: emptyValues });
  });
});

describe("pickedAfterEdit", () => {
  it("resets the pick when a prefilled field is edited", () => {
    expect(pickedAfterEdit(address.id, "line1")).toBe("");
    expect(pickedAfterEdit(address.id, "name")).toBe("");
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

describe("prefillTitleOf", () => {
  it("uses the label when present and the name otherwise", () => {
    expect(prefillTitleOf(address)).toBe("Casa · Rua das Flores 10 · Porto");
    expect(prefillTitleOf({ ...address, label: null })).toBe(
      "Ana Silva · Rua das Flores 10 · Porto",
    );
  });
});

describe("prefillLabelOf", () => {
  it("uses the label when present and the name otherwise", () => {
    expect(prefillLabelOf(address)).toBe("Casa");
    expect(prefillLabelOf({ ...address, label: null })).toBe("Ana Silva");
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

describe("profileNameOf", () => {
  it("maps a missing name to an empty string", () => {
    expect(profileNameOf({ name: null, phone: null, phoneCountry: null })).toBe("");
    expect(profileNameOf({ name: "Ana", phone: null, phoneCountry: null })).toBe("Ana");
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
