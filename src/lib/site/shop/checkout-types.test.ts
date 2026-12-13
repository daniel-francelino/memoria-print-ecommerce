import { describe, expect, it } from "vitest";
import { composeRecipientName, splitRecipientName } from "@/lib/shared/address/recipient-rules";
import { completeAddressOf } from "@/lib/site/shop/checkout-shipping";
import { checkoutShipToSchema } from "@/lib/site/shop/checkout-types";

const base = {
  firstName: "Ana",
  lastName: "Silva",
  line1: "Rua A 1",
  city: "Lisboa",
  postalCode: "1000-001",
  country: "PT",
};

const ok = (patch: Record<string, unknown>) =>
  checkoutShipToSchema.safeParse({ ...base, ...patch }).success;

describe("checkoutShipToSchema", () => {
  it("accepts a complete address", () => {
    expect(ok({})).toBe(true);
  });

  it("requires first and last name up to 25 characters", () => {
    expect(ok({ firstName: "" })).toBe(false);
    expect(ok({ lastName: undefined })).toBe(false);
    expect(ok({ firstName: "a".repeat(26) })).toBe(false);
    expect(ok({ lastName: "a".repeat(25) })).toBe(true);
    expect(ok({ firstName: "An\u0001a" })).toBe(false);
  });

  it("applies the Gelato length limits", () => {
    expect(ok({ line1: "a".repeat(36) })).toBe(false);
    expect(ok({ line2: "a".repeat(36) })).toBe(false);
    expect(ok({ city: "a".repeat(31) })).toBe(false);
    expect(ok({ postalCode: "a".repeat(16) })).toBe(false);
    expect(ok({ region: "a".repeat(36) })).toBe(false);
  });

  it("requires a region only for AU, CA and US", () => {
    expect(ok({ country: "US" })).toBe(false);
    expect(ok({ country: "us", region: " " })).toBe(false);
    expect(ok({ country: "CA", region: "ON" })).toBe(true);
    expect(ok({ country: "AU", region: "NSW" })).toBe(true);
    expect(ok({ country: "PT" })).toBe(true);
  });
});

describe("recipient names", () => {
  it("composes first and last name", () => {
    expect(composeRecipientName({ firstName: " Ana ", lastName: "Silva " })).toBe("Ana Silva");
  });

  it("splits on the first space", () => {
    expect(splitRecipientName("Ana Maria da Silva")).toEqual({
      firstName: "Ana",
      lastName: "Maria da Silva",
    });
    expect(splitRecipientName("Ana")).toEqual({ firstName: "Ana", lastName: "" });
  });
});

describe("completeAddressOf", () => {
  const address = { ...base, region: "" };

  it("requires both names and the address fields", () => {
    expect(completeAddressOf(address)).toEqual(base);
    expect(completeAddressOf({ ...address, firstName: " " })).toBeNull();
    expect(completeAddressOf({ ...address, lastName: "" })).toBeNull();
    expect(completeAddressOf({ ...address, line1: "" })).toBeNull();
  });

  it("requires a region for AU, CA and US", () => {
    expect(completeAddressOf({ ...address, country: "US" })).toBeNull();
    expect(completeAddressOf({ ...address, country: "US", region: "CA" })).not.toBeNull();
  });
});
