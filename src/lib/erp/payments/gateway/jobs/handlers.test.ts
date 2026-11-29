import { describe, expect, it, vi } from "vitest";
import {
  createGatewaySweepHandler,
  createPaymentExpireHandler,
  createShopPurgeHandler,
} from "@/lib/erp/payments/gateway/jobs/handlers";

describe("gateway sweep handler", () => {
  const env: Record<string, string> = {
    STRIPE_SECRET_KEY: "rk_test_abc",
    STRIPE_WEBHOOK_SECRETS: "whsec_abc",
  };
  const job = (signal = new AbortController().signal) => ({
    id: "a",
    kind: "gateway.sweep",
    attempts: 1,
    signal,
  });

  it("calls only the sweep with the livemode and an explicit limit", async () => {
    const rpc = vi.fn(async () => ({}));
    await createGatewaySweepHandler((name) => env[name])(job(), rpc);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("gateway_events_sweep", {
      p_expected_livemode: false,
      p_limit: 20,
    });
  });

  it("fails on invalid config and on an aborted signal without calling the database", async () => {
    const rpc = vi.fn(async () => ({}));
    await expect(createGatewaySweepHandler(() => undefined)(job(), rpc)).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(
      createGatewaySweepHandler((name) => env[name])(job(controller.signal), rpc),
    ).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("payment expire handler", () => {
  const job = (signal = new AbortController().signal) => ({
    id: "a",
    kind: "payment.expire",
    attempts: 1,
    signal,
  });

  it("calls only the expiry function with an explicit grace and limit", async () => {
    const rpc = vi.fn(async () => ({}));
    await createPaymentExpireHandler()(job(), rpc);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("payment_sessions_expire_due", {
      p_grace: "1 hour",
      p_limit: 50,
    });
  });

  it("does not call the database after an abort", async () => {
    const rpc = vi.fn(async () => ({}));
    const controller = new AbortController();
    controller.abort();
    await expect(createPaymentExpireHandler()(job(controller.signal), rpc)).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("shop purge handler", () => {
  const job = { id: "a", kind: "shop.purge", attempts: 1, signal: new AbortController().signal };

  it("purges rate limit hits and expired carts only", async () => {
    const rpc = vi.fn(async (name: string) => (name === "shop_carts_purge_expired" ? 3 : {}));
    await createShopPurgeHandler()(job, rpc);
    expect(rpc.mock.calls).toEqual([
      ["rate_limit_purge", { p_older_than: "2 days" }],
      ["shop_carts_purge_expired", { p_limit: 1000 }],
    ]);
  });

  it("repeats while full batches come back, within the time budget", async () => {
    const rpc = vi.fn(async (name: string) => (name === "shop_carts_purge_expired" ? 1000 : {}));
    let clock = 0;
    await createShopPurgeHandler(() => (clock += 10_000))(job, rpc);
    expect(rpc.mock.calls.filter(([name]) => name === "shop_carts_purge_expired")).toHaveLength(1);
  });
});
