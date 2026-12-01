export const SHOP_PATH = "/shop";
export const BAG_PATH = "/shop/cart";
export const CHECKOUT_PATH = "/shop/checkout";
export const THANKS_PATH = "/shop/thanks";
export const TRACK_PATH = "/shop/track";
export const TRAILING_SLASH = "/";

export const isPath = (pathname: string, path: string) =>
  pathname === path || pathname === `${path}${TRAILING_SLASH}`;
