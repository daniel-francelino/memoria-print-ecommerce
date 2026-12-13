import type { FavoriteItem } from "@/lib/site/shop/account/account-favorites-types";

export const FavoriteBagStatus = {
  Added: "added",
  ChooseOptions: "choose_options",
  Failed: "failed",
} as const;
export type FavoriteBagStatus = (typeof FavoriteBagStatus)[keyof typeof FavoriteBagStatus];

export type FavoriteBagResult = { productId: string; status: FavoriteBagStatus };

export const FAVORITE_BAG_QUANTITY = 1;

export const favoriteBagVariant = (item: FavoriteItem): string | null =>
  item.available && item.variantCount === 1 ? item.variantId : null;

export const favoriteIsAvailable = (item: FavoriteItem): boolean => item.available;

export const addFavoritesToBag = async (
  items: FavoriteItem[],
  add: (variantId: string) => Promise<boolean>,
): Promise<FavoriteBagResult[]> => {
  const results: FavoriteBagResult[] = [];
  for (const item of items.filter(favoriteIsAvailable)) {
    const variantId = favoriteBagVariant(item);
    if (!variantId) {
      results.push({ productId: item.productId, status: FavoriteBagStatus.ChooseOptions });
      continue;
    }
    let added = false;
    try {
      added = await add(variantId);
    } catch {
      added = false;
    }
    results.push({
      productId: item.productId,
      status: added ? FavoriteBagStatus.Added : FavoriteBagStatus.Failed,
    });
  }
  return results;
};
