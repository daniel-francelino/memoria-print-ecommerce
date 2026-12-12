import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "@/components/site/shop/checkout-form";
import { ShopLanguageContext } from "@/components/site/shop/use-shop-texts";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";
import type { Failure } from "@/lib/shared/server-utils";
import { localisedFailure } from "@/lib/site/shop/checkout-errors";
import type { AccountProfile } from "@/lib/site/shop/account/account-profile-types";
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

describe("CheckoutForm contact section", () => {
  const render = (profile?: AccountProfile) =>
    renderToStaticMarkup(
      createElement(
        ShopLanguageContext.Provider,
        { value: "en" },
        createElement(CheckoutForm, {
          country: "PT",
          countryName: "Portugal",
          terms: null,
          ...(profile ? { profile } : {}),
          onSubmit: vi.fn(),
          summary: (action) => action,
        }),
      ),
    );
  const full: AccountProfile = { name: "Ana", phone: "+351912345678", phoneCountry: "PT" };
  const { contactTitle } = shopTexts.en.payFlow;

  it("never renders an e-mail field", () => {
    expect(render()).not.toContain('id="checkout-email"');
    expect(render(full)).not.toContain('id="checkout-email"');
  });

  it("asks for name and phone when the account has neither", () => {
    const html = render();
    expect(html).toContain(contactTitle);
    expect(html).toContain('id="checkout-name"');
    expect(html).toContain('name="phone"');
    expect(html).toContain(`${shopTexts.en.account.settings.profile.phone}</label>`);
  });

  it("asks only for the phone when the account has a name", () => {
    const html = render({ ...full, phone: null, phoneCountry: null });
    expect(html).not.toContain('id="checkout-name"');
    expect(html).toContain('name="phone"');
  });

  it("asks only for the name when the account has a phone", () => {
    const html = render({ ...full, name: null });
    expect(html).toContain('id="checkout-name"');
    expect(html).not.toContain('name="phone"');
  });

  it("renders two submit buttons, each followed by the terms notice with legal links", () => {
    const html = render(full);
    expect(html.match(/type="submit"/g)).toHaveLength(2);
    expect(html.match(/rel="noopener noreferrer"/g)).toHaveLength(4);
    expect(html).not.toContain('type="checkbox" id="checkout-terms"');
  });

  it("hides the whole section when name and phone are saved", () => {
    const html = render(full);
    expect(html).not.toContain(contactTitle);
    expect(html).not.toContain('name="phone"');
  });
});
