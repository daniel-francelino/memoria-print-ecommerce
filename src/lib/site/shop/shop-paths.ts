import { toPublicPath } from "@/lib/shared/content/store-paths";

export {
  bagPath,
  checkoutPath,
  thanksPath,
  trackPath,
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
export const CHECKOUT_PARAM = "checkout";
export const PAYMENT_NOT_COMPLETED = "not_completed";

export const TOKEN_PAGE_PATHS: readonly string[] = [
  "/newsletter/confirm",
  "/newsletter/unsubscribe",
  "/shop/waitlist/confirm",
  "/shop/waitlist/forget",
];

export const isTokenPagePath = (pathname: string) =>
  TOKEN_PAGE_PATHS.some((path) => isPath(pathname, path));
