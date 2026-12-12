import { describe, expect, it } from "vitest";
import { addressIssueMessage } from "@/lib/site/shop/account/address-form-errors";
import {
  ACCOUNT_ADDRESS_LABEL_MAX,
  accountAddressInputSchema,
} from "@/lib/site/shop/account/account-addresses-types";
import { shopTexts } from "@/lib/site/shop/shop-texts";

const texts = shopTexts.pt.addresses;

const base = {
  firstName: "Ana",
  lastName: "Silva",
  line1: "Rua A",
  city: "Lisboa",
  postalCode: "1000-001",
  country: "PT",
};

const messageFor = (input: Record<string, unknown>, field: string) => {
  const result = accountAddressInputSchema.safeParse({ ...base, ...input });
  if (result.success) return null;
  const issue = result.error.issues.find((item) => item.path[0] === field);
  return issue ? addressIssueMessage(issue, texts.errors, texts.invalid) : null;
};

describe("addressIssueMessage", () => {
  it("maps empty required fields", () => {
    expect(messageFor({ line1: "" }, "line1")).toBe("Preencha este campo.");
    expect(messageFor({ city: "" }, "city")).toBe("Preencha este campo.");
    expect(messageFor({ postalCode: "" }, "postalCode")).toBe("Preencha este campo.");
  });

  it("requires first and last name with the 25 character limit", () => {
    expect(messageFor({ firstName: "" }, "firstName")).toBe("Preencha este campo.");
    expect(messageFor({ lastName: " " }, "lastName")).toBe("Preencha este campo.");
    expect(messageFor({ firstName: "x".repeat(26) }, "firstName")).toBe(
      "Use no máximo 25 caracteres.",
    );
  });

  it("requires a state for AU, CA and US", () => {
    const text = "Indique o estado, a província ou o território.";
    expect(messageFor({ country: "US", postalCode: "90210" }, "region")).toBe(text);
    expect(messageFor({ country: "US", postalCode: "90210", region: "CA" }, "region")).toBeNull();
    expect(messageFor({}, "region")).toBeNull();
  });

  it("maps too long values with the limit", () => {
    expect(messageFor({ city: "x".repeat(200) }, "city")).toBe("Use no máximo 30 caracteres.");
    expect(messageFor({ label: "x".repeat(ACCOUNT_ADDRESS_LABEL_MAX + 1) }, "label")).toBe(
      `Use no máximo ${ACCOUNT_ADDRESS_LABEL_MAX} caracteres.`,
    );
  });

  it("maps control characters in the label", () => {
    expect(messageFor({ label: "Ca\u0001sa" }, "label")).toBe("Não use caracteres especiais.");
  });

  it("asks for the Portuguese postal code format", () => {
    const hint = "Use o formato 0000-000, por exemplo 4200-044.";
    expect(messageFor({ postalCode: "4200044" }, "postalCode")).toBe(hint);
    expect(messageFor({ postalCode: "4200-04" }, "postalCode")).toBe(hint);
    expect(messageFor({ postalCode: "4200-044" }, "postalCode")).toBeNull();
    expect(messageFor({ postalCode: "12345", country: "ES" }, "postalCode")).toBeNull();
  });

  it("maps country problems", () => {
    expect(messageFor({ country: "" }, "country")).toBe("Escolha um país da lista.");
    expect(messageFor({ country: "P1" }, "country")).toBe("Escolha um país da lista.");
  });
});
