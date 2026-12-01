import type { CartItem } from "@/lib/site/shop/cart-types";

export const subtotalOf = (items: CartItem[]): number | null => {
  let sum = 0;
  for (const item of items) {
    if (item.lineCents === null) return null;
    sum += item.lineCents;
  }
  return sum;
};
