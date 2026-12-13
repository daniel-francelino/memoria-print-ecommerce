import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  TRACKING_INVALID_MESSAGE,
  TRACKING_REQUEST_MESSAGE,
  TRACKING_TOO_MANY_MESSAGE,
} from "@/lib/site/shop/tracking-types";
import {
  TRACKING_MIN_MS,
  runTrackingRequest,
  runTrackingVerify,
  type TrackingDeps,
} from "@/lib/site/shop/tracking";

const caller = { ipHash: "ab".repeat(32) };
const request = { order: "OS-2027-0001", email: "a@b.pt" };
const verify = { ...request, code: "123456" };
const order = {
  code: "MP-7K2Q-9XM4",
  status: "confirmed",
  createdAt: "2027-01-01T00:00:00Z",
  confirmedAt: null,
  completedAt: null,
  cancelledAt: null,
  deliveryMethod: "shipping",
  currency: "EUR",
  etaMinDays: 3,
  etaMaxDays: 5,
  chargesCents: 500,
  totalCents: 2500,
  lines: [{ name: "Print A", quantity: 2, lineCents: 2000 }],
};

const build = (answer: unknown, allow = true, clock = [0, 0]) => {
  const rpc = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const allowed = vi.fn(async (_key: string, _limit: number, _window: string) => allow);
  const sleep = vi.fn(async () => undefined);
  const times = [...clock];
  const deps: TrackingDeps = {
    rpc,
    allowed,
    sleep,
    hmac: async (value) => `h(${value})`,
    now: () => times.shift() ?? 0,
  };
  return { deps, rpc, allowed, sleep };
};

describe("runTrackingRequest", () => {
  it("answers the same text for success and for a failing rpc", async () => {
    const ok = await runTrackingRequest(build({ status: "sent" }).deps, caller, request);
    const broken = await runTrackingRequest(build(new Error("boom")).deps, caller, request);
    expect(ok).toEqual({ ok: true, message: TRACKING_REQUEST_MESSAGE });
    expect(broken).toEqual(ok);
  });

  it("fails closed when the limiter denies and never calls the database", async () => {
    const t = build({ status: "sent" }, false);
    const out = await runTrackingRequest(t.deps, caller, request);
    expect(out).toEqual({ ok: false, message: TRACKING_TOO_MANY_MESSAGE });
    expect(t.rpc).not.toHaveBeenCalled();
  });

  it("limits per IP and per order, without the plain e-mail in the key", async () => {
    const t = build({ status: "sent" });
    await runTrackingRequest(t.deps, caller, request);
    const keys = t.allowed.mock.calls.map((call) => String(call[0]));
    expect(keys[0]).toContain(caller.ipHash);
    expect(keys[1]).toContain("track-req:ord:");
    expect(keys.join()).toContain("h(os-2027-0001:a@b.pt)");
  });

  it("pads fast answers to the minimum duration", async () => {
    const t = build({ status: "sent" }, true, [0, 10]);
    await runTrackingRequest(t.deps, caller, request);
    expect(t.sleep).toHaveBeenCalledWith(TRACKING_MIN_MS - 10);
  });
});

describe("runTrackingVerify", () => {
  it("returns the public order on ok", async () => {
    const t = build({ status: "ok", order });
    const out = await runTrackingVerify(t.deps, caller, verify);
    expect(out).toEqual({ ok: true, order: { ...order, number: order.code } });
    expect(t.rpc).toHaveBeenCalledWith(ServiceRpc.ShopTrackingVerify, {
      p_order_ref: request.order,
      p_email: request.email,
      p_code: "123456",
    });
  });

  it("gives one answer for invalid, malformed and failing rpc", async () => {
    const expected = { ok: false, message: TRACKING_INVALID_MESSAGE };
    expect(await runTrackingVerify(build({ status: "invalid" }).deps, caller, verify)).toEqual(
      expected,
    );
    expect(await runTrackingVerify(build({ status: "ok" }).deps, caller, verify)).toEqual(expected);
    expect(await runTrackingVerify(build(new Error("x")).deps, caller, verify)).toEqual(expected);
  });

  it("strips fields the view contract does not list", async () => {
    const out = await runTrackingVerify(
      build({ status: "ok", order: { ...order, customerEmail: "a@b.pt" } }).deps,
      caller,
      verify,
    );
    expect(JSON.stringify(out)).not.toContain("customerEmail");
  });

  it("fails closed on rate limit", async () => {
    const t = build({ status: "ok", order }, false);
    const out = await runTrackingVerify(t.deps, caller, verify);
    expect(out).toEqual({ ok: false, message: TRACKING_TOO_MANY_MESSAGE });
    expect(t.rpc).not.toHaveBeenCalled();
  });
});
