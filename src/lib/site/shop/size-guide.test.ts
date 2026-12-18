import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ShopLanguageContext } from "@/components/site/shop/use-shop-texts";
import { VariantPicker } from "@/components/site/shop/variant-picker";
import type { Language } from "@/lib/shared/content/types";
import {
  productVariantSchema,
  shopRichBlockSchema,
  type ShopRichBlock,
} from "@/lib/site/shop/catalog-types";
import { shopTexts } from "@/lib/site/shop/shop-texts";

const ID = "11111111-1111-4111-8111-111111111111";

const variant = productVariantSchema.parse({
  id: ID,
  sku: "A",
  priceCents: 2499,
  leadTimeDays: null,
  options: [],
});

const guide: ShopRichBlock = shopRichBlockSchema.parse({
  title: null,
  body: null,
  image: {
    url: "https://cdn.example/guide.jpg",
    thumbUrl: "https://cdn.example/guide-small.jpg",
    width: 1200,
    height: 1600,
    alt: { pt: "", en: "", es: "" },
  },
});

const render = (language: Language, sizeGuide: ShopRichBlock | null) =>
  renderToStaticMarkup(
    createElement(
      ShopLanguageContext.Provider,
      { value: language },
      createElement(VariantPicker, {
        variants: [variant],
        currency: "EUR",
        value: ID,
        onChange: () => undefined,
        sizeGuide,
      }),
    ),
  );

describe("size guide button", () => {
  it("is hidden without a size guide", () => {
    const html = render("pt", null);
    for (const language of ["pt", "en", "es"] as const) {
      expect(html).not.toContain(shopTexts[language].sizeGuide.button);
    }
    expect(html).not.toContain('<button type="button" class="inline-flex');
  });

  it("is shown beside the legend in every language", () => {
    for (const language of ["pt", "en", "es"] as const) {
      const html = render(language, guide);
      expect(html).toContain(shopTexts[language].sizeGuide.button);
      expect(html).toContain('aria-haspopup="dialog"');
      expect(html).toContain('aria-expanded="false"');
    }
  });

  it("keeps the dialog closed on first render", () => {
    expect(render("pt", guide)).not.toContain("guide.jpg");
  });

  it("has copy for every language", () => {
    for (const language of ["pt", "en", "es"] as const) {
      const copy = shopTexts[language].sizeGuide;
      expect(copy.button.length).toBeGreaterThan(0);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.close.length).toBeGreaterThan(0);
    }
  });
});
