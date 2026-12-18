import type { Failure } from "@/lib/shared/server-utils";
import type { ShopTexts } from "@/lib/site/shop/shop-texts";

const TEXT_KEY: Partial<Record<Failure["code"], keyof ShopTexts["errors"]>> = {
  account_required: "accountRequired",
  cart_not_claimed: "cartNotClaimed",
  cart_handle_limit: "cartHandleLimit",
  cart_token_conflict: "cartTokenConflict",
  cart_changed: "cartChanged",
  checkout_in_progress: "checkoutInProgress",
  awaiting_limit: "awaitingLimit",
  shipping_price_changed: "shippingChanged",
  shipping_quote_stale: "shippingStale",
  shipping_method_unavailable: "shippingMethodUnavailable",
};

export const localisedFailure = (failure: Failure, errors: ShopTexts["errors"]): string => {
  const key = TEXT_KEY[failure.code];
  return key ? errors[key] : failure.message;
};
