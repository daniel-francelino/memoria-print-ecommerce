import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "@/components/site/shop/checkout-form";
import { ShopLanguageContext } from "@/components/site/shop/use-shop-texts";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";
import type { Failure } from "@/lib/shared/server-utils";
import { localisedFailure } from "@/lib/site/shop/checkout-errors";
import { shopTexts } from "@/lib/site/shop/shop-texts";

const failure = (code: Failure["code"]): Failure => ({ ok: false, code, message: "mensagem pt" });

const CODES = [
  ["account_required", "accountRequired"],
  ["cart_not_claimed", "cartNotClaimed"],
  ["cart_handle_limit", "cartHandleLimit"],
  ["cart_token_conflict", "cartTokenConflict"],
  ["cart_changed", "cartChanged"],
  ["checkout_in_progress", "checkoutInProgress"],
] as const;

describe("localisedFailure", () => {
  it.each(SUPPORTED_LANGUAGES)("localises every claim and checkout code (%s)", (language) => {
    const { errors } = shopTexts[language];
    for (const [code, key] of CODES) {
      expect(localisedFailure(failure(code), errors)).toBe(errors[key]);
      expect(errors[key]).not.toBe("");
    }
  });

  it("keeps the server message for codes without a storefront text", () => {
    expect(localisedFailure(failure("invalid"), shopTexts.en.errors)).toBe("mensagem pt");
  });

  it("gives en and es texts that differ from the pt-PT ones", () => {
    for (const [, key] of CODES) {
      expect(shopTexts.en.errors[key]).not.toBe(shopTexts.pt.errors[key]);
      expect(shopTexts.es.errors[key]).not.toBe(shopTexts.pt.errors[key]);
    }
  });
});

describe("CheckoutForm account e-mail", () => {
  const render = (submitBlocked: boolean) =>
    renderToStaticMarkup(
      createElement(
        ShopLanguageContext.Provider,
        { value: "en" },
        createElement(CheckoutForm, {
          country: "PT",
          countryName: "Portugal",
          terms: null,
          accountEmail: "ana@account.pt",
          submitBlocked,
          onSubmit: vi.fn(),
        }),
      ),
    );

  it("shows the account e-mail as a read-only field", () => {
    const html = render(false);
    const input = html.match(/<input[^>]*id="checkout-email"[^>]*>/)?.[0] ?? "";
    expect(input).toContain('value="ana@account.pt"');
    expect(input).toContain('readOnly=""');
  });
});
