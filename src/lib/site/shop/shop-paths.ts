import { toPublicPath } from "@/lib/shared/content/store-paths";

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

export const isPath = (pathname: string, path: string) => {
  const publicPathname = toPublicPath(pathname);
  return publicPathname === path || publicPathname === `${path}${TRAILING_SLASH}`;
};

export const PAYMENT_PARAM = "payment";
export const PAYMENT_NOT_COMPLETED = "not_completed";
