import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductDetail } from "@/components/site/shop/product-detail";
import { PreviousPrice, PreviousPriceLabel } from "@/components/site/shop/previous-price";
import { ShopLanguageContext } from "@/components/site/shop/use-shop-texts";
import type { Language } from "@/lib/shared/content/types";
import {
  catalogItemSchema,
  productVariantSchema,
  type CatalogPage,
  type ShopProduct,
} from "@/lib/site/shop/catalog-types";
import {
  PREVIOUS_PRICE_DISPLAY_DAYS,
  PREVIOUS_PRICE_DISPLAY_READY,
  PREVIOUS_PRICE_WINDOW_HOURS,
  gateCatalogPage,
  gateShopProduct,
  validPreviousPrice,
} from "@/lib/site/shop/previous-price";
import { buildProductJsonLd } from "@/lib/site/shop/seo";

const ID = "11111111-1111-4111-8111-111111111111";
const BASE = "https://memoriaprint.pt";

const itemInput = { id: ID, name: "Print", slug: "print", slugs: {}, fromPriceCents: 2499 };
const variantInput = { id: ID, sku: "A", priceCents: 2499, leadTimeDays: null, options: [] };

const page = (previous: number | null, from = 2499): CatalogPage => ({
  status: "ok",
  currency: "EUR",
  total: 1,
  items: [
    catalogItemSchema.parse({
      ...itemInput,
      fromPriceCents: from,
      previousPriceCents: previous,
      variantCount: 1,
    }),
  ],
});

const detail = (previous: number | null, price = 2499): ShopProduct => ({
  status: "ok",
  currency: "EUR",
  product: {
    id: ID,
    name: "Print",
    slug: "print",
    slugs: {},
    description: null,
    images: [],
    variants: [
      productVariantSchema.parse({
        ...variantInput,
        priceCents: price,
        previousPriceCents: previous,
      }),
    ],
  },
});

const render = (
  language: Language,
  previous: number | null,
  current: number,
  label: PreviousPriceLabel,
) =>
  renderToStaticMarkup(
    createElement(
      ShopLanguageContext.Provider,
      { value: language },
      createElement(PreviousPrice, {
        previousCents: previous,
        currentCents: current,
        currency: "EUR",
        label,
      }),
    ),
  );

describe("previous price schema", () => {
  it("parses a missing key as null", () => {
    expect(
      catalogItemSchema.parse({ ...itemInput, variantCount: 1 }).previousPriceCents,
    ).toBeNull();
    expect(productVariantSchema.parse(variantInput).previousPriceCents).toBeNull();
  });

  it("accepts null and an integer", () => {
    expect(
      catalogItemSchema.parse({ ...itemInput, variantCount: 1, previousPriceCents: null })
        .previousPriceCents,
    ).toBeNull();
    expect(
      productVariantSchema.parse({ ...variantInput, previousPriceCents: 3000 }).previousPriceCents,
    ).toBe(3000);
  });

  it("rejects non-integer and non-positive values", () => {
    expect(productVariantSchema.safeParse({ ...variantInput, previousPriceCents: 0 }).success).toBe(
      false,
    );
    expect(
      productVariantSchema.safeParse({ ...variantInput, previousPriceCents: 10.5 }).success,
    ).toBe(false);
  });
});

describe("previous price gate", () => {
  it("ships with the display flag off", () => {
    expect(PREVIOUS_PRICE_DISPLAY_READY).toBe(false);
  });

  it("mirrors the documented SQL constants", () => {
    expect(PREVIOUS_PRICE_DISPLAY_DAYS).toBe(30);
    expect(PREVIOUS_PRICE_WINDOW_HOURS).toBe(PREVIOUS_PRICE_DISPLAY_DAYS * 24);
  });

  it("drops the value while the flag is off", () => {
    expect(gateCatalogPage(page(3000)).items[0]?.previousPriceCents).toBeNull();
    expect(gateShopProduct(detail(3000)).product?.variants[0]?.previousPriceCents).toBeNull();
  });

  it("keeps only a value above the current price when the flag is on", () => {
    expect(gateCatalogPage(page(3000), true).items[0]?.previousPriceCents).toBe(3000);
    expect(gateCatalogPage(page(2499), true).items[0]?.previousPriceCents).toBeNull();
    expect(gateCatalogPage(page(2000), true).items[0]?.previousPriceCents).toBeNull();
    expect(gateShopProduct(detail(3000), true).product?.variants[0]?.previousPriceCents).toBe(3000);
    expect(gateShopProduct(detail(2000), true).product?.variants[0]?.previousPriceCents).toBeNull();
  });

  it("never changes current prices", () => {
    expect(gateCatalogPage(page(3000), true).items[0]?.fromPriceCents).toBe(2499);
    expect(gateShopProduct(detail(3000), true).product?.variants[0]?.priceCents).toBe(2499);
  });

  it("validates against the current price", () => {
    expect(validPreviousPrice(null, 100)).toBeNull();
    expect(validPreviousPrice(undefined, 100)).toBeNull();
    expect(validPreviousPrice(100, 100)).toBeNull();
    expect(validPreviousPrice(101, 100)).toBe(101);
  });
});

describe("PreviousPrice component", () => {
  it("renders nothing unless previous is above current", () => {
    expect(render("pt", null, 2499, PreviousPriceLabel.Visible)).toBe("");
    expect(render("pt", 2499, 2499, PreviousPriceLabel.Visible)).toBe("");
    expect(render("pt", 2000, 2499, PreviousPriceLabel.Visible)).toBe("");
  });

  it("strikes the previous price through", () => {
    const html = render("pt", 3000, 2499, PreviousPriceLabel.Hidden);
    expect(html).toContain("<s");
    expect(html).toContain("30,00");
    expect(html).not.toContain("24,99");
  });

  it("uses a visually hidden label on cards", () => {
    expect(render("pt", 3000, 2499, PreviousPriceLabel.Hidden)).toContain(
      'class="sr-only">Preço anterior',
    );
  });

  it("shows the visible label per language", () => {
    const labels: Record<Language, string> = {
      pt: "Preço anterior",
      en: "Previous price",
      es: "Precio anterior",
    };
    for (const language of ["pt", "en", "es"] as const) {
      const html = render(language, 3000, 2499, PreviousPriceLabel.Visible);
      expect(html).toContain(labels[language]);
      expect(html).not.toContain("sr-only");
    }
  });

  it("never uses the word promotion", () => {
    for (const language of ["pt", "en", "es"] as const) {
      expect(render(language, 3000, 2499, PreviousPriceLabel.Visible)).not.toMatch(
        /promo[cç]|promotion|sale|oferta/i,
      );
    }
  });
});

describe("ProductDetail markup", () => {
  const variant = (previous: number | null) =>
    productVariantSchema.parse({ ...variantInput, previousPriceCents: previous });

  const renderDetail = (previous: number | null) =>
    renderToStaticMarkup(
      createElement(
        ShopLanguageContext.Provider,
        { value: "pt" },
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          createElement(ProductDetail, {
            productId: ID,
            name: "Print",
            description: null,
            images: [],
            variants: [variant(previous)],
            currency: "EUR",
            onAdd: () => Promise.reject(new Error("unused")),
          }),
        ),
      ),
    );

  it("keeps the original price markup when there is no previous price", () => {
    const html = renderDetail(null);
    expect(html).toContain('<p class="font-display text-2xl text-terracota-escura">24,99');
    expect(html).toContain(
      '<p class="shrink-0 pt-3 font-display text-xl text-terracota-escura lg:hidden">24,99',
    );
    expect(html).not.toMatch(/<s[\s>]/);
    expect(html).not.toContain("items-baseline gap-x-3");
    expect(html).not.toContain("flex shrink-0 flex-col");
  });

  it("keeps the original price markup for an invalid previous price", () => {
    expect(renderDetail(2499)).toBe(renderDetail(null));
  });

  it("adds the layout classes only with a valid previous price", () => {
    const html = renderDetail(3000);
    expect(html).toContain("flex flex-wrap items-baseline gap-x-3");
    expect(html).toContain("flex flex-col");
    expect(html).toMatch(/<s[\s>]/);
  });
});

describe("price isolation", () => {
  it("keeps JSON-LD offers on the current price", () => {
    const data = buildProductJsonLd({
      base: BASE,
      language: "pt",
      currency: "EUR",
      product: {
        name: "Print",
        slugs: { pt: "print" },
        description: null,
        variants: [{ priceCents: 2499, sku: "A", previousPriceCents: 3000 } as never],
      },
    });
    expect(data?.["offers"]).toMatchObject({ price: "24.99", priceCurrency: "EUR" });
    expect(JSON.stringify(data)).not.toContain("30.00");
  });

  it("is mentioned only by the allowlisted price-display files", () => {
    const root = join(process.cwd(), "src");
    const allowed = new Set([
      "components/site/shop/catalog-view.tsx",
      "components/site/shop/listing-card.ts",
      "components/site/shop/previous-price.tsx",
      "components/site/shop/product-card.tsx",
      "components/site/shop/product-detail.tsx",
      "lib/erp/markets/pricing-types.ts",
      "lib/erp/markets/pricing.functions.ts",
      "lib/site/shop/catalog-search.test.ts",
      "lib/site/shop/catalog-search.ts",
      "lib/site/shop/catalog-types.ts",
      "lib/site/shop/previous-price.test.ts",
      "lib/site/shop/previous-price.ts",
      "lib/site/shop/product-description.test.ts",
      "lib/site/shop/showcase-join.ts",
    ]);
    const offenders: string[] = [];
    const keyOf = (path: string) => relative(root, path).split(sep).join("/");
    const mentions = (path: string) =>
      !allowed.has(keyOf(path)) && readFileSync(path, "utf8").includes("previousPriceCents");
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(name) && mentions(path)) offenders.push(keyOf(path));
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
