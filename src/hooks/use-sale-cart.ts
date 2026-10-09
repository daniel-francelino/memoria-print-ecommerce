import { useState } from "react";

import {
  DiscountKind,
  MAX_LINE_QUANTITY,
  cartTotals,
  newCartLine,
  type CartLine,
} from "@/lib/sales/cart";
import type { SaleCatalogVariant } from "@/lib/sales/types";

/** The cart of a sale: its lines, the discount and the totals that follow from both. */
export function useSaleCart() {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [discountKind, setDiscountKind] = useState<DiscountKind>(DiscountKind.Percent);
  const [discount, setDiscount] = useState("");

  const totals = cartTotals(lines, discountKind, discount);

  return {
    lines,
    discountKind,
    discount,
    setDiscountKind,
    setDiscount,
    ...totals,
    inCart: Object.fromEntries(lines.map((line) => [line.id, line.quantity])),
    add: (variant: SaleCatalogVariant) =>
      setLines((current) =>
        current.some((line) => line.id === variant.id)
          ? current.map((line) =>
              line.id === variant.id
                ? { ...line, quantity: Math.min(line.quantity + 1, MAX_LINE_QUANTITY) }
                : line,
            )
          : [...current, newCartLine(variant)],
      ),
    /** A quantity of zero or less takes the line out. */
    setQuantity: (id: string, quantity: number) =>
      setLines((current) =>
        quantity <= 0
          ? current.filter((line) => line.id !== id)
          : current.map((line) =>
              line.id === id ? { ...line, quantity: Math.min(quantity, MAX_LINE_QUANTITY) } : line,
            ),
      ),
    setPrice: (id: string, price: string) =>
      setLines((current) => current.map((line) => (line.id === id ? { ...line, price } : line))),
    clear: () => {
      setLines([]);
      setDiscount("");
    },
  };
}

export type SaleCart = ReturnType<typeof useSaleCart>;
