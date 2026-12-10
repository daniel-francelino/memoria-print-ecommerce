import type { CatalogPage, ShopProduct } from "@/lib/site/shop/catalog-types";

export const PREVIOUS_PRICE_DISPLAY_READY = false;
export const PREVIOUS_PRICE_WINDOW_HOURS = 720;
export const PREVIOUS_PRICE_DISPLAY_DAYS = 30;

export const validPreviousPrice = (
  previousCents: number | null | undefined,
  currentCents: number,
): number | null =>
  typeof previousCents === "number" && previousCents > currentCents ? previousCents : null;

export const gateCatalogPage = (
  page: CatalogPage,
  ready: boolean = PREVIOUS_PRICE_DISPLAY_READY,
): CatalogPage => ({
  ...page,
  items: page.items.map((item) => ({
    ...item,
    previousPriceCents: ready
      ? validPreviousPrice(item.previousPriceCents, item.fromPriceCents)
      : null,
  })),
});

export const gateShopProduct = (
  detail: ShopProduct,
  ready: boolean = PREVIOUS_PRICE_DISPLAY_READY,
): ShopProduct =>
  detail.product
    ? {
        ...detail,
        product: {
          ...detail.product,
          variants: detail.product.variants.map((variant) => ({
            ...variant,
            previousPriceCents: ready
              ? validPreviousPrice(variant.previousPriceCents, variant.priceCents)
              : null,
          })),
        },
      }
    : detail;
