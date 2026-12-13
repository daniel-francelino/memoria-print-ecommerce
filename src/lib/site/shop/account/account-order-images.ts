import type { ShopImage } from "@/lib/site/shop/catalog-types";
import { imageOf, type ShowcaseSite } from "@/lib/site/shop/showcase-join";

export const withOrderImages = <T extends { productId: string; image: ShopImage | null }>(
  items: T[],
  site: ShowcaseSite | null,
): T[] => {
  if (!site) return items;
  const products = new Map(site.showcase.products.map((product) => [product.id, product]));
  return items.map((item) => {
    const product = products.get(item.productId);
    return { ...item, image: product ? imageOf(site, product) : null };
  });
};
