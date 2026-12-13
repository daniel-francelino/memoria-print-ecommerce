import { describe, expect, it } from "vitest";
import {
  addressLines,
  countryNameOf,
  paymentDetail,
  paymentMethodLabel,
  showTax,
} from "@/lib/site/shop/account/order-detail-view";
import { shopTexts } from "@/lib/site/shop/shop-texts";

const texts = shopTexts.pt.account.orderDetail;

describe("paymentMethodLabel", () => {
  it("maps known methods and falls back to other", () => {
    expect(paymentMethodLabel("card", texts)).toBe("Cartão");
    expect(paymentMethodLabel("mbway", texts)).toBe("MB WAY");
    expect(paymentMethodLabel("transfer", texts)).toBe("Transferência bancária");
    expect(paymentMethodLabel("paypal", texts)).toBe("Outro");
    expect(paymentMethodLabel(null, texts)).toBe("Outro");
  });
});

describe("paymentDetail", () => {
  it("needs last4", () => {
    expect(paymentDetail({ method: "card", brand: "Visa", last4: null }, texts)).toBeNull();
    expect(paymentDetail({ method: "card", brand: "Visa", last4: "4242" }, texts)).toBe(
      "Visa terminado em 4242",
    );
    expect(paymentDetail({ method: "card", brand: null, last4: "4242" }, texts)).toBe(
      "Cartão terminado em 4242",
    );
  });
});

describe("addressLines", () => {
  it("skips empty parts", () => {
    expect(
      addressLines(
        {
          name: "Ana",
          line1: "Rua A 1",
          line2: null,
          city: "Porto",
          region: null,
          postalCode: "4000-001",
          country: "PT",
        },
        "Portugal",
      ),
    ).toEqual(["Ana", "Rua A 1", "4000-001 Porto", "Portugal"]);
  });
});

describe("countryNameOf", () => {
  it("returns the code when unknown", () => {
    expect(countryNameOf("PT", "pt")).toBe("Portugal");
    expect(countryNameOf("!", "pt")).toBe("!");
  });
});

describe("showTax", () => {
  it("only when positive", () => {
    expect(showTax(0)).toBe(false);
    expect(showTax(100)).toBe(true);
  });
});
