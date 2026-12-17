import { describe, expect, it, vi } from "vitest";
import { runCheckoutStatus, type UnpaidOrdersDeps } from "@/lib/site/shop/account/unpaid-orders";
import { checkoutStatusInputSchema } from "@/lib/site/shop/account/unpaid-orders-types";

const ID = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";

const deps = (answer: unknown): UnpaidOrdersDeps => ({
  rpc: vi.fn(async () => answer),
  allowed: async () => true,
  tokenHash: async () => "\\x11",
  fail: () => undefined,
});

describe("runCheckoutStatus", () => {
  it("requires a checkout id", () => {
    expect(checkoutStatusInputSchema.safeParse({}).success).toBe(false);
    expect(checkoutStatusInputSchema.safeParse({ checkoutId: ID }).success).toBe(true);
  });

  it("polls the given checkout and returns the phase only", async () => {
    const d = deps({ status: "ok", checkoutId: ID, phase: "awaiting" });
    expect(await runCheckoutStatus(d, "ip", "token", { checkoutId: ID })).toEqual({
      ok: true,
      checkoutId: ID,
      phase: "awaiting",
    });
    expect(d.rpc).toHaveBeenCalledWith("shop_checkout_status", {
      p_session_hash: "\\x11",
      p_checkout: ID,
    });
  });

  it("fails without a token and on not found", async () => {
    expect(await runCheckoutStatus(deps({}), "ip", null, { checkoutId: ID })).toEqual({
      ok: false,
    });
    const d = deps({ status: "not_found" });
    expect(await runCheckoutStatus(d, "ip", "token", { checkoutId: ID })).toEqual({ ok: false });
  });
});
