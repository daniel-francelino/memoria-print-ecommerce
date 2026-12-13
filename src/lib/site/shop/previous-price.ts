import type { CatalogPage, ShopProduct } from "@/lib/site/shop/catalog-types";

export const PREVIOUS_PRICE_WINDOW_HOURS = 720;
export const PREVIOUS_PRICE_DISPLAY_DAYS = 30;

export const validPreviousPrice = (
  previousCents: number | null | undefined,
  currentCents: number,
): number | null =>
  typeof previousCents === "number" && previousCents > currentCents ? previousCents : null;

export const gateCatalogPage = (page: CatalogPage): CatalogPage => ({
  ...page,
  items: page.items.map((item) => ({
    ...item,
    previousPriceCents: validPreviousPrice(item.previousPriceCents, item.fromPriceCents),
  })),
});

export const gateShopProduct = (detail: ShopProduct): ShopProduct =>
  detail.product
    ? {
        ...detail,
        product: {
          ...detail.product,
          variants: detail.product.variants.map((variant) => ({
            ...variant,
            previousPriceCents: validPreviousPrice(variant.previousPriceCents, variant.priceCents),
          })),
        },
      }
    : detail;
