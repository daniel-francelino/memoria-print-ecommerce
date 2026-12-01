import { useShopLanguage } from "@/components/site/shop/use-shop-texts";
import { collectionIndexPath } from "@/lib/site/shop/shop-paths";

export const useCollectionIndexPath = (): string => collectionIndexPath(useShopLanguage());
