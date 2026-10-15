import { z } from "zod";

import type { PickedCustomer } from "@/components/erp/customers/customer-picker";
import type { Offer } from "@/lib/erp/catalog/types";
import type { SaleVariant } from "@/lib/erp/sales/types";
import { parseEurosToCents } from "@/lib/shared/format";

/** `supply` and `offer` only come from the order search: made-to-order lines cannot be sold directly. */
export type GridVariant = SaleVariant & {
  supply?: "stock" | "made_to_order";
  offer?: Offer;
};

export type CartLine = GridVariant & { quantity: number; price: string };

/** The sale being built on this device: cart, customer and discount. */
export type Draft = {
  cart: CartLine[];
  customer: PickedCustomer | null;
  discountKind: "percent" | "amount";
  discount: string;
  attempt: string;
  /** True from the moment the sale is sent until the server answers: a reload then verifies by the key. */
  pending?: boolean;
  savedAt: number;
};

/** The sale that was just finished: what the confirmation banner shows. */
export type SaleDone = { id: string; total: number; change: number };

export const emptyDraft = (): Draft => ({
  cart: [],
  customer: null,
  discountKind: "percent",
  discount: "",
  attempt: crypto.randomUUID(),
  savedAt: Date.now(),
});

/** What is read from the browser storage is checked: an old or edited value falls back to empty. */
const isDraft = (value: unknown): value is Draft =>
  typeof value === "object" &&
  value !== null &&
  Array.isArray((value as { cart?: unknown }).cart) &&
  typeof (value as { attempt?: unknown }).attempt === "string" &&
  typeof (value as { savedAt?: unknown }).savedAt === "number";

export const draftSchema = z.custom<Draft>(isDraft);
export const heldSchema = z.array(draftSchema);

/**
 * Most that can go in the cart: for a direct sale what is available (the server would refuse more);
 * for an order (lines from the order search, which carry `supply`) any amount.
 */
export const maxOf = (variant: GridVariant) =>
  variant.supply === undefined ? Math.max(Math.floor(variant.available), 0) : 999;

/**
 * Amounts a customer is likely to hand over for what is due in cash: the next round values above
 * it (5, 10, 20, 50 and 100 euros), never less than what is due. At most four.
 */
export const cashSuggestions = (dueCents: number) => {
  if (dueCents <= 0) return [];
  const values = [500, 1000, 2000, 5000, 10000].map((step) => Math.ceil(dueCents / step) * step);
  return [...new Set(values.filter((value) => value > dueCents))].sort((a, b) => a - b).slice(0, 4);
};

export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable);

/** The amounts of a cart: all in cents. */
export type CartTotals = {
  subtotal: number;
  /** The percentage typed, when the discount is in percent (0 otherwise). */
  percentValue: number;
  discountCents: number;
  total: number;
  units: number;
};

export function totalsOf(draft: Draft): CartTotals {
  const { cart, discountKind, discount } = draft;
  const subtotal = cart.reduce((sum, line) => {
    const price = parseEurosToCents(line.price);
    return sum + line.quantity * (typeof price === "number" ? price : line.priceCents);
  }, 0);
  const percentValue = discountKind === "percent" ? Number(discount.replace(",", ".")) || 0 : 0;
  const amountValue = discountKind === "amount" ? (parseEurosToCents(discount) ?? 0) : 0;
  const discountCents =
    discountKind === "percent" ? Math.round((subtotal * percentValue) / 100) : amountValue;
  return {
    subtotal,
    percentValue,
    discountCents,
    total: Math.max(subtotal - discountCents, 0),
    units: cart.reduce((sum, line) => sum + line.quantity, 0),
  };
}
