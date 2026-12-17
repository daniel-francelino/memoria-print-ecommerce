import { describe, expect, it, vi } from "vitest";
import {
  createDueCheckoutsStep,
  createShopExpireHandler,
  createShopExpireStaleHandler,
} from "@/lib/erp/payments/gateway/jobs/shop-expire";
import { createShopPurgeHandler } from "@/lib/erp/payments/gateway/jobs/handlers";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import { createFakePaymentGateway } from "@/lib/shared/payments/fake";
import type { CreateSessionInput } from "@/lib/shared/payments/types";

const HOUR = 60 * 60 * 1000;
const CHECKOUT_A = "11111111-1111-4111-8111-111111111111";
const CHECKOUT_B = "22222222-2222-4222-8222-222222222222";
const env: Record<string, string> = { STRIPE_SECRET_KEY: "rk_test_abc" };
const job = { id: "j", kind: "shop.expire", attempts: 1, signal: new AbortController().signal };

const input = (key: string): CreateSessionInput => ({
  reference: { kind: "checkout", id: key },
  idempotencyKey: key,
  currency: "EUR",
  lines: [{ name: "Print", unitAmountCents: 2400, quantity: 1 }],
  shipping: null,
  customerEmail: null,
  allowedMethods: ["card"],
  locale: null,
  expiresAt: new Date(HOUR),
  successUrl: "https://example.com/ok",
  cancelUrl: "https://example.com/no",
});

const rpcFor = (rows: { checkout_id: string; external_id: string | null }[]) => {
  const calls: [string, unknown][] = [];
  const rpc = vi.fn(async (name: string, args: unknown) => {
    calls.push([name, args]);
    if (name === "shop_checkouts_expire_candidates") {
      return (args as { p_limit: number }).p_limit === 1 ? [] : rows;
    }
    return "expired";
  });
  return { rpc, calls };
};

const run = (
  gateway: ReturnType<typeof createFakePaymentGateway>,
  rpc: ReturnType<typeof rpcFor>["rpc"],
) =>
  createShopExpireHandler(
    (name) => env[name],
    () => gateway,
  )(job, rpc);

describe("shop expire handler", () => {
  it("expires the Stripe session before the database order", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession(input("a"));
    const order: string[] = [];
    vi.spyOn(gateway, "expireSession").mockImplementation(async () => {
      order.push("stripe");
    });
    const { rpc, calls } = rpcFor([{ checkout_id: CHECKOUT_A, external_id: session.externalId }]);
    const base = rpc.getMockImplementation();
    rpc.mockImplementation(async (name: string, args: unknown) => {
      if (name === "shop_checkout_expire_checked") order.push("db");
      return base ? base(name, args) : "expired";
    });
    await run(gateway, rpc);
    expect(order).toEqual(["stripe", "db"]);
    expect(calls.map(([name]) => name)).toEqual([
      "shop_checkouts_expire_candidates",
      "shop_checkout_expire_checked",
      "shop_checkouts_expire_candidates",
    ]);
  });

  it("closes the order when Stripe no longer knows the session (404)", async () => {
    const gateway = createFakePaymentGateway();
    const { rpc, calls } = rpcFor([{ checkout_id: CHECKOUT_A, external_id: "cs_test_missing" }]);
    await run(gateway, rpc);
    expect(calls.map(([name]) => name)).toContain("shop_checkout_expire_checked");
  });

  it("does not expire the order when the Stripe session already completed", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession(input("b"));
    gateway.markPaid(session.externalId);
    const expire = vi.spyOn(gateway, "expireSession");
    const { rpc, calls } = rpcFor([{ checkout_id: CHECKOUT_B, external_id: session.externalId }]);
    await run(gateway, rpc);
    expect(expire).not.toHaveBeenCalled();
    expect(calls.map(([name]) => name)).not.toContain("shop_checkout_expire_checked");
  });

  it("skips the order when expiring races with a completion", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession(input("c"));
    vi.spyOn(gateway, "expireSession").mockImplementation(async () => {
      gateway.markPaid(session.externalId);
      throw new PaymentError(PaymentErrorCode.Api4xx, { status: 400 });
    });
    const { rpc, calls } = rpcFor([{ checkout_id: CHECKOUT_A, external_id: session.externalId }]);
    await run(gateway, rpc);
    expect(calls.map(([name]) => name)).not.toContain("shop_checkout_expire_checked");
  });

  it("keeps the order open and fails the job when Stripe errors", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession(input("d"));
    vi.spyOn(gateway, "expireSession").mockRejectedValue(
      new PaymentError(PaymentErrorCode.Api5xx, { status: 503 }),
    );
    const { rpc, calls } = rpcFor([{ checkout_id: CHECKOUT_A, external_id: session.externalId }]);
    await expect(run(gateway, rpc)).rejects.toThrow("shop_expire_failed");
    expect(calls.map(([name]) => name)).not.toContain("shop_checkout_expire_checked");
  });

  it("expires checkouts that never got a Stripe session without calling Stripe", async () => {
    const gateway = createFakePaymentGateway();
    const expire = vi.spyOn(gateway, "expireSession");
    const { rpc, calls } = rpcFor([{ checkout_id: CHECKOUT_A, external_id: null }]);
    await run(gateway, rpc);
    expect(expire).not.toHaveBeenCalled();
    expect(calls.map(([name]) => name)).toContain("shop_checkout_expire_checked");
  });

  it("alerts by failing the job when an awaiting order is still stale after the sweep", async () => {
    const gateway = createFakePaymentGateway();
    const rpc = vi.fn(async (name: string, _args?: unknown) =>
      name === "shop_checkouts_expire_candidates"
        ? [{ checkout_id: CHECKOUT_A, external_id: null }]
        : "expired",
    );
    await expect(run(gateway, rpc)).rejects.toThrow("shop_expire_stale");
    const stale = rpc.mock.calls
      .filter(([name]) => name === "shop_checkouts_expire_candidates")
      .at(-1);
    expect(stale?.[1]).toEqual({ p_limit: 1, p_grace_minutes: 75 });
  });
});

describe("shop expire budget", () => {
  it("asks for a bounded batch and stops cleanly when the time budget is spent", async () => {
    const gateway = createFakePaymentGateway();
    const rows = Array.from({ length: 5 }, (_, index) => ({
      checkout_id: `00000000-0000-4000-8000-00000000000${index}`,
      external_id: null,
    }));
    const { rpc, calls } = rpcFor(rows);
    let clock = 0;
    await createShopExpireHandler(
      (name) => env[name],
      () => gateway,
      () => (clock += 4_000),
    )(job, rpc);
    const expired = calls.filter(([name]) => name === "shop_checkout_expire_checked");
    expect(expired.length).toBeGreaterThan(0);
    expect(expired.length).toBeLessThan(rows.length);
    expect(calls[0]?.[1]).toMatchObject({ p_limit: 20 });
    expect(calls.filter(([name]) => name === "shop_checkouts_expire_candidates")).toHaveLength(1);
  });
});

describe("shop purge due checkouts step", () => {
  const purgeJob = {
    id: "p",
    kind: "shop.purge",
    attempts: 1,
    signal: new AbortController().signal,
  };

  it("never expires a paid but unsettled session in the database", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession(input("p1"));
    gateway.markPaid(session.externalId);
    const { rpc, calls } = rpcFor([{ checkout_id: CHECKOUT_A, external_id: session.externalId }]);
    await createShopPurgeHandler(
      Date.now,
      () => null,
      createDueCheckoutsStep(
        (name) => env[name],
        () => gateway,
      ),
    )(purgeJob, rpc);
    const names = calls.map(([name]) => name);
    expect(names).not.toContain("shop_checkouts_expire_due");
    expect(names).not.toContain("shop_checkout_expire_checked");
    expect(calls.find(([name]) => name === "shop_checkouts_expire_candidates")?.[1]).toMatchObject({
      p_grace_minutes: 15,
    });
  });

  it("expires the Stripe session first for an ordinary due checkout", async () => {
    const gateway = createFakePaymentGateway();
    const session = await gateway.createCheckoutSession(input("p2"));
    const { rpc, calls } = rpcFor([{ checkout_id: CHECKOUT_A, external_id: session.externalId }]);
    await createShopPurgeHandler(
      Date.now,
      () => null,
      createDueCheckoutsStep(
        (name) => env[name],
        () => gateway,
      ),
    )(purgeJob, rpc);
    expect((await gateway.retrieveSession(session.externalId)).status).toBe("expired");
    expect(calls.map(([name]) => name)).toContain("shop_checkout_expire_checked");
  });
});

describe("shop expire stale handler", () => {
  const staleJob = (externalIds: string[]) => ({
    id: "s",
    kind: "shop.expire_stale",
    attempts: 1,
    signal: new AbortController().signal,
    payload: { externalIds },
  });

  it("expires superseded sessions and tolerates 404 and completed ones", async () => {
    const gateway = createFakePaymentGateway();
    const open = await gateway.createCheckoutSession(input("s1"));
    const paid = await gateway.createCheckoutSession(input("s2"));
    gateway.markPaid(paid.externalId);
    await createShopExpireStaleHandler(
      (name) => env[name],
      () => gateway,
    )(staleJob([open.externalId, paid.externalId, "cs_test_gone"]), vi.fn());
    expect((await gateway.retrieveSession(open.externalId)).status).toBe("expired");
    expect((await gateway.retrieveSession(paid.externalId)).status).toBe("complete");
  });

  it("fails the job so it is retried while Stripe keeps erroring", async () => {
    const gateway = createFakePaymentGateway();
    const open = await gateway.createCheckoutSession(input("s3"));
    vi.spyOn(gateway, "expireSession").mockRejectedValue(
      new PaymentError(PaymentErrorCode.Api5xx, { status: 503 }),
    );
    await expect(
      createShopExpireStaleHandler(
        (name) => env[name],
        () => gateway,
      )(staleJob([open.externalId]), vi.fn()),
    ).rejects.toThrow("shop_expire_failed");
  });
});
