import { describe, expect, it } from "vitest";
import { addressIssueMessage } from "@/lib/site/shop/account/address-form-errors";
import {
  ACCOUNT_ADDRESS_LABEL_MAX,
  accountAddressInputSchema,
} from "@/lib/site/shop/account/account-addresses-types";
import { shopTexts } from "@/lib/site/shop/shop-texts";

const texts = shopTexts.pt.addresses;

const base = {
  name: "Ana",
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

  it("does not require a recipient name", () => {
    const { name: _name, ...withoutName } = base;
    expect(accountAddressInputSchema.safeParse(withoutName).success).toBe(true);
  });

  it("maps too long values with the limit", () => {
    expect(messageFor({ city: "x".repeat(200) }, "city")).toBe("Use no máximo 80 caracteres.");
    expect(messageFor({ label: "x".repeat(ACCOUNT_ADDRESS_LABEL_MAX + 1) }, "label")).toBe(
      `Use no máximo ${ACCOUNT_ADDRESS_LABEL_MAX} caracteres.`,
    );
  });

  it("maps control characters in the label", () => {
    expect(messageFor({ label: "Ca\u0001sa" }, "label")).toBe("Não use caracteres especiais.");
  });

  it("maps country problems", () => {
    expect(messageFor({ country: "" }, "country")).toBe("Escolha um país da lista.");
    expect(messageFor({ country: "P1" }, "country")).toBe("Escolha um país da lista.");
  });
});
