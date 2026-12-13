import { productRefFor } from "@/lib/shared/content/link";
import type { CatalogItem, ListingItem, ProductSlugs } from "@/lib/site/shop/catalog-types";
import type { Language } from "@/lib/shared/content/types";

export const catalogItemOf = (
  item: ListingItem,
  language: Language,
  productSlugs: Record<string, ProductSlugs> = {},
): CatalogItem | null =>
  item.buyable
    ? {
        id: item.productId,
        name: item.title[language].trim() || item.title.pt,
        slug: productRefFor(productSlugs, item.productId, language),
        slugs: productSlugs[item.productId] ?? {},
        fromPriceCents: item.buyable.fromPriceCents,
        previousPriceCents: item.buyable.previousPriceCents,
        variantCount: item.buyable.variantCount,
        image: item.image,
      }
    : null;
