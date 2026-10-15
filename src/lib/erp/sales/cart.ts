import { centsToEurosInput, maskMoney, maskQuantity, parseEurosToCents } from "@/lib/shared/format";
import type { ValueOf } from "@/lib/shared/enums";
import type { SaleCatalogVariant } from "./types";

export const DiscountKind = { Percent: "percent", Amount: "amount" } as const;
export type DiscountKind = ValueOf<typeof DiscountKind>;

export type CartLine = SaleCatalogVariant & { quantity: number; price: string };

export const MAX_LINE_QUANTITY = 999;

export const newCartLine = (variant: SaleCatalogVariant): CartLine => ({
  ...variant,
  quantity: 1,
  price: centsToEurosInput(variant.priceCents),
});

export const linePriceCents = (line: CartLine) => {
  const price = parseEurosToCents(line.price);
  return typeof price === "number" ? price : line.priceCents;
};

export const maskDiscountAmount = maskMoney;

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
