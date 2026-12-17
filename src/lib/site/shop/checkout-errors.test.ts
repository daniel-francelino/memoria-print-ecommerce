import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CheckoutForm } from "@/components/site/shop/checkout-form";
import { ShopLanguageContext } from "@/components/site/shop/use-shop-texts";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";
import type { Failure } from "@/lib/shared/server-utils";
import { localisedFailure } from "@/lib/site/shop/checkout-errors";
import type { AccountAddress } from "@/lib/site/shop/account/account-addresses-types";
import type { CartItem } from "@/lib/site/shop/cart-types";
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
  ["awaiting_limit", "awaitingLimit"],
  ["shipping_price_changed", "shippingChanged"],
  ["shipping_quote_stale", "shippingStale"],
  ["shipping_method_unavailable", "shippingMethodUnavailable"],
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
  const render = (
    profile?: AccountProfile,
    savedAddresses?: AccountAddress[],
    items: CartItem[] = [],
  ) =>
    renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(
          ShopLanguageContext.Provider,
          { value: "en" },
          createElement(CheckoutForm, {
            country: "PT",
            countryName: "Portugal",
            items,
            currency: "EUR",
            terms: null,
            ...(profile ? { profile } : {}),
            ...(savedAddresses ? { savedAddresses } : {}),
            onSubmit: vi.fn(),
            onSaveAddress: vi.fn(),
            summary: (action) => action,
          }),
        ),
      ),
    );
  const full: AccountProfile = {
    firstName: "Ana",
    lastName: "Silva",
    phone: "+351912345678",
    phoneCountry: "PT",
  };
  const { contactTitle } = shopTexts.en.payFlow;

  it("never renders an e-mail field", () => {
    expect(render()).not.toContain('id="checkout-email"');
    expect(render(full)).not.toContain('id="checkout-email"');
  });

  it("asks for name and phone when the account has neither", () => {
    const html = render();
    expect(html).toContain(contactTitle);
    expect(html).toContain('id="checkout-firstName"');
    expect(html).toContain('id="checkout-lastName"');
    expect(html).toContain('autoComplete="given-name"');
    expect(html).toContain('autoComplete="family-name"');
    expect(html).toContain('maxLength="25"');
    expect(html).toContain('name="phone"');
    expect(html).toContain(`${shopTexts.en.account.settings.profile.phone}</label>`);
  });

  it("asks only for the phone when the profile has both names", () => {
    const html = render({ ...full, phone: null, phoneCountry: null });
    expect(html).not.toContain('id="checkout-firstName"');
    expect(html).not.toContain('id="checkout-lastName"');
    expect(html).toContain('name="phone"');
  });

  it("asks for the missing last name and keeps the saved first name", () => {
    const html = render({ ...full, lastName: null });
    expect(html).toContain('id="checkout-firstName"');
    expect(html).toContain('id="checkout-lastName"');
    expect(html).toContain('value="Ana"');
  });

  it("asks only for the name when the account has a phone", () => {
    const html = render({ ...full, firstName: null, lastName: null });
    expect(html).toContain('id="checkout-firstName"');
    expect(html).toContain('id="checkout-lastName"');
    expect(html).not.toContain('name="phone"');
  });

  it("renders two submit buttons, each followed by the terms notice with legal links", () => {
    const html = render(full);
    expect(html.match(/type="submit"/g)).toHaveLength(2);
    expect(html.match(/rel="noopener noreferrer"/g)).toHaveLength(4);
    expect(html).not.toContain('type="checkbox" id="checkout-terms"');
  });

  it("shows the country select and the save-address checkbox for a manual address", () => {
    const html = render(full);
    expect(html).toContain('role="combobox"');
    expect(html).toContain('id="checkout-save-address"');
    expect(html).toContain(shopTexts.en.checkout.saveAddress);
  });

  it("shows the selected saved address card without country select or save checkbox", () => {
    const saved: AccountAddress = {
      id: "11111111-1111-4111-8111-111111111111",
      label: null,
      line1: "Rua das Flores 10",
      line2: null,
      city: "Porto",
      region: null,
      postalCode: "4000-001",
      country: "PT",
      version: 1,
      isDefault: true,
    };
    const html = render(full, [saved]);
    expect(html).toContain(shopTexts.en.checkoutAddresses.deliverTo("Ana Silva"));
    expect(html).not.toContain('role="combobox"');
    expect(html).not.toContain('id="checkout-save-address"');
    expect(html).not.toContain('id="checkout-line1"');
  });

  it("lists the cart items read-only in the products card", () => {
    const item: CartItem = {
      variantId: "11111111-1111-4111-8111-111111111111",
      productId: "22222222-2222-4222-8222-222222222222",
      productName: "Print Aurora",
      sku: "AUR-A4",
      quantity: 2,
      available: true,
      unitPriceCents: 1500,
      lineCents: 3000,
      leadTimeDays: null,
      options: [{ attribute: "size", option: "A4" }],
      image: null,
    };
    const html = render(full, undefined, [item]);
    expect(html).toContain(shopTexts.en.payFlow.itemsTitle);
    expect(html).toContain("Print Aurora");
    expect(html).toContain(shopTexts.en.drawer.quantityOf(2));
    expect(html).toContain(shopTexts.en.line.remove("Print Aurora"));
    expect(html).not.toContain("cart-qty-");
  });

  it("drops the shipping note, trust line and terms summaries", () => {
    const html = render(full);
    expect(html).not.toContain("Stripe");
  });

  it("hides the whole section when name and phone are saved", () => {
    const html = render(full);
    expect(html).not.toContain(contactTitle);
    expect(html).not.toContain('name="phone"');
  });
});
