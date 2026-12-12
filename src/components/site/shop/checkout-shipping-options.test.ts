import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CheckoutShippingOptions } from "@/components/site/shop/checkout-shipping-options";
import { ShopLanguageContext } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import {
  ShippingOptionsKind,
  type ShippingOptionsState,
  type ShippingPriceChange,
} from "@/lib/site/shop/checkout-shipping";
import { ShippingUnavailableReason } from "@/lib/site/shop/shipping-quote-types";
import { shopTexts } from "@/lib/site/shop/shop-texts";

const texts = shopTexts.en.shipping;
const CURRENCY = "EUR";

const ready: ShippingOptionsState = {
  kind: ShippingOptionsKind.Ready,
  currency: CURRENCY,
  options: [
    { method: "express", name: "Express", shippingCents: 990, etaMin: 2, etaMax: 3 },
    { method: "standard", name: null, shippingCents: 390, etaMin: 5, etaMax: 8 },
  ],
};

const render = (
  state: ShippingOptionsState,
  selectedMethod: string | null = null,
  priceChange: ShippingPriceChange | null = null,
) =>
  renderToStaticMarkup(
    createElement(
      ShopLanguageContext.Provider,
      { value: "en" },
      createElement(CheckoutShippingOptions, {
        state,
        selectedMethod,
        onSelect: vi.fn(),
        onRetry: vi.fn(),
        priceChange,
        onConfirmChange: vi.fn(),
      }),
    ),
  );

describe("CheckoutShippingOptions", () => {
  it("renders nothing when live shipping is off", () => {
    expect(render({ kind: ShippingOptionsKind.Off })).toBe("");
  });

  it("asks for the address before quoting", () => {
    const html = render({ kind: ShippingOptionsKind.NeedsAddress });
    expect(html).toContain(texts.needsAddress);
    expect(html).not.toContain('type="radio"');
  });

  it("shows a polite loading skeleton", () => {
    const html = render({ kind: ShippingOptionsKind.Loading });
    expect(html).toContain(texts.title);
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain(texts.loading);
    expect(html).not.toContain('type="radio"');
  });

  it("lists the options and selects the cheapest by default", () => {
    const html = render(ready);
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/type="radio"/g)).toHaveLength(2);
    expect(html).toContain(formatMoney(390, CURRENCY));
    expect(html).toContain(formatMoney(990, CURRENCY));
    expect(html).toContain(texts.eta(5, 8));
    expect(html).toContain(texts.fallbackName(2));
    expect(html).toMatch(/checked=""[^>]*value="standard"/);
    expect(html).not.toMatch(/checked=""[^>]*value="express"/);
  });

  it("honours an explicit selection", () => {
    expect(render(ready, "express")).toMatch(/checked=""[^>]*value="express"/);
  });

  it("explains an unavailable cart with a retry", () => {
    const html = render({
      kind: ShippingOptionsKind.Unavailable,
      reason: ShippingUnavailableReason.NoSingleQuote,
    });
    expect(html).toContain('role="alert"');
    expect(html).toContain(texts.noSingleQuote);
    expect(html).toContain(shopTexts.en.state.retry);
  });

  it("shows the error state with a retry", () => {
    const html = render({ kind: ShippingOptionsKind.Error });
    expect(html).toContain(texts.error);
  });

  it("asks to confirm a changed price showing old and new values", () => {
    const html = render(ready, null, { previousCents: 390, currentCents: 490 });
    expect(html).toContain(texts.confirmChanged);
    expect(html).toContain(
      texts.priceChanged(formatMoney(390, CURRENCY), formatMoney(490, CURRENCY)),
    );
    expect(html).toContain(texts.confirmButton);
  });
});
