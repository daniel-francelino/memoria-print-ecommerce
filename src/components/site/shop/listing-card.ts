import type { CatalogItem, ListingItem } from "@/lib/site/shop/catalog-types";
import type { Language } from "@/lib/shared/content/types";

export const catalogItemOf = (item: ListingItem, language: Language): CatalogItem | null =>
  item.buyable
    ? {
        id: item.productId,
        name: item.title[language].trim() || item.title.pt,
        fromPriceCents: item.buyable.fromPriceCents,
        variantCount: item.buyable.variantCount,
        image: item.image,
      }
    : null;
