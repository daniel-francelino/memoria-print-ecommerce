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
};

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

const emptyValues: Record<CheckoutFieldKey, string> = {
  email: "a@b.pt",
  name: "",
  phone: "912",
  line1: "",
  line2: "",
  postalCode: "",
  city: "",
  region: "",
};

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

  it("keeps the pick when email or phone is edited", () => {
    expect(pickedAfterEdit(address.id, "email")).toBe(address.id);
    expect(pickedAfterEdit(address.id, "phone")).toBe(address.id);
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
