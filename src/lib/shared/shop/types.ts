import type { ValueOf } from "@/lib/shared/enums";

export const CHECKOUT_MAX_LINES = 20;
export const CHECKOUT_MIN_TTL_MINUTES = 31;
export const CHECKOUT_MAX_TTL_MINUTES = 1440;
export const SHOP_TECHNICAL_MAX_QUANTITY = 999;
export const SHOP_DEFAULT_MAX_QUANTITY_PER_ITEM = 10;
export const SHOP_DEFAULT_MAX_CART_LINES = 20;
export const LEGAL_VERSION_LABEL_MAX = 40;
export const LEGAL_SOURCE_REF_MAX = 200;
export const LEGAL_HASH_LENGTH = 64;
export const RATE_LIMIT_KEY_MAX = 200;

export const CheckoutState = {
  Created: "created",
  AwaitingPayment: "awaiting_payment",
  Processing: "processing",
  Paid: "paid",
  Expired: "expired",
  Failed: "failed",
  Review: "review",
} as const;
export type CheckoutState = ValueOf<typeof CheckoutState>;

export const CHECKOUT_TRANSITIONS: Record<CheckoutState, readonly CheckoutState[]> = {
  [CheckoutState.Created]: [CheckoutState.AwaitingPayment, CheckoutState.Expired],
  [CheckoutState.AwaitingPayment]: [
    CheckoutState.Processing,
    CheckoutState.Paid,
    CheckoutState.Review,
    CheckoutState.Expired,
    CheckoutState.Failed,
  ],
  [CheckoutState.Processing]: [
    CheckoutState.Paid,
    CheckoutState.Review,
    CheckoutState.Expired,
    CheckoutState.Failed,
  ],
  [CheckoutState.Paid]: [CheckoutState.Review],
  [CheckoutState.Expired]: [CheckoutState.Paid, CheckoutState.Review],
  [CheckoutState.Failed]: [],
  [CheckoutState.Review]: [CheckoutState.Paid],
};

export const LegalDocumentKind = {
  Terms: "terms",
  Privacy: "privacy",
  Returns: "returns",
} as const;
export type LegalDocumentKind = ValueOf<typeof LegalDocumentKind>;

export type CheckoutLine = {
  variantId: string;
  sku: string;
  name: string;
  unitCents: number;
  quantity: number;
  lineCents: number;
  priceRowId: string;
  priceRevision: number;
};

export function canTransitionCheckout(from: CheckoutState, to: CheckoutState): boolean {
  return CHECKOUT_TRANSITIONS[from].includes(to);
}

export function checkoutSubtotalCents(lines: readonly CheckoutLine[]): number {
  return lines.reduce((sum, line) => sum + line.lineCents, 0);
}

export function checkoutTotalCents(input: {
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  taxIncluded: boolean;
}): number {
  return input.subtotalCents + input.shippingCents + (input.taxIncluded ? 0 : input.taxCents);
}
