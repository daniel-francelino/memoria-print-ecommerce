import { describe, expect, it } from "vitest";
import type { CheckoutOutcome } from "@/lib/site/shop/checkout";
import { ATTEMPT_EXPIRED_DIAGNOSTIC } from "@/lib/site/shop/checkout-types";
import { PayTargetKind, isStripeCheckoutUrl, payTargetOf } from "@/lib/site/shop/pay-redirect";

const ID = "11111111-1111-4111-8111-111111111111";

describe("isStripeCheckoutUrl", () => {
  it("accepts only https on the Stripe checkout host", () => {
    expect(isStripeCheckoutUrl("https://checkout.stripe.com/c/pay/cs_test_1")).toBe(true);
    expect(isStripeCheckoutUrl("http://checkout.stripe.com/c/pay")).toBe(false);
    expect(isStripeCheckoutUrl("https://checkout.stripe.com.evil.test/x")).toBe(false);
    expect(isStripeCheckoutUrl("not a url")).toBe(false);
  });
});

describe("payTargetOf", () => {
  it("redirects to a valid Stripe url", () => {
    const outcome: CheckoutOutcome = {
      ok: true,
      checkoutId: ID,
      url: "https://checkout.stripe.com/c/pay/cs_test_1",
    };
    expect(payTargetOf(outcome)).toEqual({
      kind: PayTargetKind.Redirect,
      url: "https://checkout.stripe.com/c/pay/cs_test_1",
    });
  });

  it("goes to the return page when no url is needed", () => {
    expect(payTargetOf({ ok: true, checkoutId: ID, url: null })).toEqual({
      kind: PayTargetKind.Thanks,
    });
  });

  it("never redirects to a foreign url", () => {
    expect(payTargetOf({ ok: true, checkoutId: ID, url: "https://evil.test/pay" })).toEqual({
      kind: PayTargetKind.Restart,
    });
  });

  it("asks to restart when the attempt expired", () => {
    const outcome: CheckoutOutcome = {
      ok: false,
      code: "unavailable",
      message: "x",
      diagnostic: ATTEMPT_EXPIRED_DIAGNOSTIC,
    };
    expect(payTargetOf(outcome)).toEqual({ kind: PayTargetKind.Restart });
  });

  it("keeps other failures as failures", () => {
    const outcome: CheckoutOutcome = { ok: false, code: "unavailable", message: "x" };
    expect(payTargetOf(outcome)).toEqual({ kind: PayTargetKind.Failed, outcome });
  });
});
