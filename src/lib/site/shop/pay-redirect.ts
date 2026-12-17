import { ATTEMPT_EXPIRED_DIAGNOSTIC } from "@/lib/site/shop/checkout-types";
import type { CheckoutOutcome } from "@/lib/site/shop/checkout";

export const STRIPE_CHECKOUT_HOST = "checkout.stripe.com";

export const PayTargetKind = {
  Redirect: "redirect",
  Thanks: "thanks",
  Restart: "restart",
  Failed: "failed",
} as const;
export type PayTargetKind = (typeof PayTargetKind)[keyof typeof PayTargetKind];

export type PayTarget =
  | { kind: typeof PayTargetKind.Redirect; url: string }
  | { kind: typeof PayTargetKind.Thanks }
  | { kind: typeof PayTargetKind.Restart }
  | { kind: typeof PayTargetKind.Failed; outcome: Extract<CheckoutOutcome, { ok: false }> };

export const isStripeCheckoutUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === STRIPE_CHECKOUT_HOST;
  } catch {
    return false;
  }
};

export const payTargetOf = (outcome: CheckoutOutcome): PayTarget => {
  if (outcome.ok) {
    if (outcome.url === null) return { kind: PayTargetKind.Thanks };
    if (isStripeCheckoutUrl(outcome.url)) return { kind: PayTargetKind.Redirect, url: outcome.url };
    return { kind: PayTargetKind.Restart };
  }
  if ("diagnostic" in outcome && outcome.diagnostic === ATTEMPT_EXPIRED_DIAGNOSTIC) {
    return { kind: PayTargetKind.Restart };
  }
  return { kind: PayTargetKind.Failed, outcome };
};
