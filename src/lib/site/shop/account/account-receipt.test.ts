import { describe, expect, it, vi } from "vitest";
import { createFakePaymentGateway } from "@/lib/shared/payments/fake";
import {
  runGetAccountReceipt,
  type AccountReceiptDeps,
} from "@/lib/site/shop/account/account-receipt";

const input = { number: "MP-8G6Q-RU6K" };

const deps = (rpc: unknown, over: Partial<AccountReceiptDeps> = {}) => {
  const gateway = createFakePaymentGateway();
  const fail = vi.fn();
  const built: AccountReceiptDeps = {
    rpc: async () => rpc,
    allowed: async () => true,
    tokenHash: async () => "hash",
    fail,
    gateway: () => gateway,
    ...over,
  };
  return { built, fail };
};

describe("runGetAccountReceipt", () => {
  it("returns the gateway receipt for the owner's order", async () => {
    const { built } = deps({ status: "ok", paymentRef: "pi_123" });
    const out = await runGetAccountReceipt(built, "ip", "token", input);
    expect(out).toEqual({ ok: true, url: expect.stringContaining("pi_123") });
  });

  it("fails without a session token and never calls the database", async () => {
    const rpc = vi.fn();
    const { built } = deps(null, { rpc });
    expect(await runGetAccountReceipt(built, "ip", null, input)).toEqual({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails for unknown orders and malformed references", async () => {
    for (const answer of [
      { status: "not_found" },
      { status: "none" },
      { status: "ok", paymentRef: "../x" },
    ]) {
      const { built } = deps(answer);
      expect(await runGetAccountReceipt(built, "ip", "token", input)).toEqual({ ok: false });
    }
  });

  it("fails when rate limited, without touching the database", async () => {
    const rpc = vi.fn();
    const { built, fail } = deps(null, { rpc, allowed: async () => false });
    expect(await runGetAccountReceipt(built, "ip", "token", input)).toEqual({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
    expect(fail).toHaveBeenCalled();
  });

  it("fails when the gateway is not configured or throws", async () => {
    const { built } = deps({ status: "ok", paymentRef: "pi_123" }, { gateway: () => null });
    expect(await runGetAccountReceipt(built, "ip", "token", input)).toEqual({ ok: false });
    const broken = createFakePaymentGateway();
    broken.retrieveReceiptUrl = async () => {
      throw new Error("down");
    };
    const { built: second } = deps(
      { status: "ok", paymentRef: "pi_123" },
      { gateway: () => broken },
    );
    expect(await runGetAccountReceipt(second, "ip", "token", input)).toEqual({ ok: false });
  });
});
