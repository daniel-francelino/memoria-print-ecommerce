export {
  BAG_PATH,
  CHECKOUT_PATH,
  COLLECTION_SEGMENT,
  PRODUCT_SEGMENT,
  THANKS_PATH,
  TRACK_PATH,
  collectionIndexPath,
  collectionPath,
  productPath,
} from "@/lib/shared/content/store-paths";

export const TRAILING_SLASH = "/";

export const isPath = (pathname: string, path: string) =>
  pathname === path || pathname === `${path}${TRAILING_SLASH}`;
