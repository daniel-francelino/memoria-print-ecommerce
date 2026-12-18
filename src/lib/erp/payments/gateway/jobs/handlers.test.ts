import { describe, expect, it, vi } from "vitest";
import { supportStorage } from "@/lib/shared/jobs/support-storage.server";
import {
  createGatewaySweepHandler,
  createPaymentExpireHandler,
  createShopPurgeHandler,
} from "@/lib/erp/payments/gateway/jobs/handlers";
import { createFakePaymentGateway } from "@/lib/shared/payments/fake";

vi.mock("@/lib/shared/jobs/support-storage.server", () => ({ supportStorage: vi.fn(() => null) }));

const gatewayOf = () => createFakePaymentGateway();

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
    await createGatewaySweepHandler((name) => env[name], gatewayOf)(job(), rpc);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("gateway_events_sweep", {
      p_expected_livemode: false,
      p_limit: 20,
    });
  });

  it("expires the sibling sessions the sweep returns, best effort", async () => {
    const gateway = createFakePaymentGateway();
    const expire = vi
      .spyOn(gateway, "expireSession")
      .mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue(undefined);
    const rpc = vi.fn(async () => ({
      expired_sessions: [
        { session_id: "s1", external_id: "cs_1" },
        { session_id: "s2", external_id: "cs_2" },
      ],
    }));
    await createGatewaySweepHandler(
      (name) => env[name],
      () => gateway,
    )(job(), rpc);
    expect(expire.mock.calls.map((call) => call[0])).toEqual(["cs_1", "cs_2"]);
  });

  it("fails on invalid config and on an aborted signal without calling the database", async () => {
    const rpc = vi.fn(async () => ({}));
    await expect(
      createGatewaySweepHandler(() => undefined, gatewayOf)(job(), rpc),
    ).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(
      createGatewaySweepHandler((name) => env[name], gatewayOf)(job(controller.signal), rpc),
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

  it("purges rate limit hits, expires due checkouts and purges expired carts only", async () => {
    const rpc = vi.fn(async (name: string) => (name === "shop_carts_purge_expired" ? 3 : {}));
    await createShopPurgeHandler()(job, rpc);
    expect(rpc.mock.calls).toEqual([
      ["rate_limit_purge", { p_older_than: "2 days" }],
      ["shop_checkouts_expire_due", { p_limit: 500 }],
      ["shop_orders_unpaid_scrub", { p_limit: 1000 }],
      ["shop_tracking_codes_purge", { p_limit: 1000 }],
      ["customer_auth_purge", { p_limit: 1000 }],
      ["shop_waitlist_purge", { p_limit: 1000 }],
      ["newsletter_purge", { p_limit: 1000 }],
      ["email_events_purge", { p_limit: 1000 }],
      ["jobs_purge", { p_limit: 1000 }],
      ["shop_analytics_purge", { p_limit: 1000 }],
      ["shop_carts_purge_expired", { p_limit: 1000 }],
    ]);
  });

  it("uses the guarded support storage factory for both support steps", async () => {
    const remove = vi.fn(async () => ({ ok: true as const }));
    const storage = { remove, list: vi.fn(async () => ({ objects: [], truncated: false })) };
    vi.mocked(supportStorage).mockReturnValue({ storage, put: vi.fn() } as never);
    const rpc = vi.fn(async (name: string) =>
      name === "support_attachments_purge_list" ? { status: "ok", paths: ["support/a.png"] } : {},
    );
    await createShopPurgeHandler()(job, rpc);
    expect(supportStorage).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledWith(["support/a.png"]);
    expect(storage.list).toHaveBeenCalledWith("support/");
    vi.mocked(supportStorage).mockReturnValue(null);
  });

  it("runs every later purge when one throws, then fails the job", async () => {
    const rpc = vi.fn(async (name: string) => {
      if (name === "shop_waitlist_purge") throw new Error("boom");
      return {};
    });
    await expect(createShopPurgeHandler()(job, rpc)).rejects.toThrow("shop_purge_failed");
    const names = rpc.mock.calls.map(([name]) => name);
    expect(names).toContain("newsletter_purge");
    expect(names).toContain("jobs_purge");
    expect(names.at(-1)).toBe("shop_carts_purge_expired");
  });

  it("does not swallow an abort", async () => {
    const controller = new AbortController();
    const rpc = vi.fn(async () => {
      controller.abort();
      throw new Error("aborted");
    });
    await expect(
      createShopPurgeHandler()({ ...job, signal: controller.signal }, rpc),
    ).rejects.toThrow("aborted");
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("repeats while full batches come back, within the time budget", async () => {
    const rpc = vi.fn(async (name: string) => (name === "shop_carts_purge_expired" ? 1000 : {}));
    let clock = 0;
    await createShopPurgeHandler(() => (clock += 10_000))(job, rpc);
    expect(rpc.mock.calls.filter(([name]) => name === "shop_carts_purge_expired")).toHaveLength(1);
  });
});
