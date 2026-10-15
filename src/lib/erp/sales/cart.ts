import { centsToEurosInput, maskMoney, maskQuantity, parseEurosToCents } from "@/lib/shared/format";
import type { ValueOf } from "@/lib/shared/enums";

import type { SaleCatalogVariant } from "./types";

export const DiscountKind = { Percent: "percent", Amount: "amount" } as const;
export type DiscountKind = ValueOf<typeof DiscountKind>;

/** A variation in the cart; `price` is the text of the price field (euros), editable by who may. */
export type CartLine = SaleCatalogVariant & { quantity: number; price: string };

export const MAX_LINE_QUANTITY = 999;

export const newCartLine = (variant: SaleCatalogVariant): CartLine => ({
  ...variant,
  quantity: 1,
  price: centsToEurosInput(variant.priceCents),
});

/** The price typed in the line, or the list price while the text is not a valid amount. */
export const linePriceCents = (line: CartLine) => {
  const price = parseEurosToCents(line.price);
  return typeof price === "number" ? price : line.priceCents;
};

/** Discount in euros: the same "bank app" mask as every money field; empty stays empty. */
export const maskDiscountAmount = maskMoney;

/** Discount in percent: digits with up to two decimals, never above 100. */
export const maskDiscountPercent = (typed: string) => {
  const masked = maskQuantity(typed, 2);
  return Number(masked.replace(",", ".")) > 100 ? "100" : masked;
};

export function cartTotals(cart: CartLine[], kind: DiscountKind, discount: string) {
  const subtotal = cart.reduce((sum, line) => sum + line.quantity * linePriceCents(line), 0);
  const percent = kind === DiscountKind.Percent ? Number(discount.replace(",", ".")) || 0 : 0;
  const discountCents =
    kind === DiscountKind.Percent
      ? Math.round((subtotal * percent) / 100)
      : (parseEurosToCents(discount) ?? 0);
  return { subtotal, percent, discountCents, total: Math.max(subtotal - discountCents, 0) };
}
