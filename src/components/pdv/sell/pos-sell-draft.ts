import { z } from "zod";
import type { PickedCustomer } from "@/components/erp/customers/customer-picker";
import type { Offer } from "@/lib/erp/catalog/types";
import type { SaleVariant } from "@/lib/erp/sales/types";
import { parseEurosToCents } from "@/lib/shared/format";

export type GridVariant = SaleVariant & {
  supply?: "stock" | "made_to_order";
  offer?: Offer;
};

export type CartLine = GridVariant & { quantity: number; price: string };

export type Draft = {
  cart: CartLine[];
  customer: PickedCustomer | null;
  discountKind: "percent" | "amount";
  discount: string;
  attempt: string;
  pending?: boolean;
  savedAt: number;
};

export type SaleDone = { id: string; total: number; change: number };

export const emptyDraft = (): Draft => ({
  cart: [],
  customer: null,
  discountKind: "percent",
  discount: "",
  attempt: crypto.randomUUID(),
  savedAt: Date.now(),
});

const isDraft = (value: unknown): value is Draft =>
  typeof value === "object" &&
  value !== null &&
  Array.isArray((value as { cart?: unknown }).cart) &&
  typeof (value as { attempt?: unknown }).attempt === "string" &&
  typeof (value as { savedAt?: unknown }).savedAt === "number";

export const draftSchema = z.custom<Draft>(isDraft);
export const heldSchema = z.array(draftSchema);

export const maxOf = (variant: GridVariant) =>
  variant.supply === undefined ? Math.max(Math.floor(variant.available), 0) : 999;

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

export type CartTotals = {
  subtotal: number;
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
