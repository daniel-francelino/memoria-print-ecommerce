import { describe, expect, it } from "vitest";
import { reconcileSessions } from "@/lib/erp/payments/gateway/jobs/reconcile";
import { createFakePaymentGateway, FakeFailure } from "@/lib/shared/payments/fake";

const HOUR = 3_600_000;
const SESSION_A = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const SESSION_B = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";

const input = (key: string) => ({
  reference: { kind: "checkout" as const, id: key },
  idempotencyKey: key,
  currency: "EUR",
  lines: [{ name: "Print", unitAmountCents: 2500, quantity: 1 }],
  shipping: null,
  customerEmail: null,
  allowedMethods: ["card"],
  locale: null,
  expiresAt: new Date(HOUR),
  successUrl: "https://example.com/ok",
  cancelUrl: "https://example.com/no",
});

async function setup(failure?: FakeFailure) {
  const gateway = createFakePaymentGateway({ now: () => new Date(0) });
  const paid = await gateway.createCheckoutSession(input("s-paid"));
  const unpaid = await gateway.createCheckoutSession(input("s-unpaid"));
  gateway.markPaid(paid.externalId);
  const reader = failure ? createFakePaymentGateway({ failure }) : gateway;
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const rpc = async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    if (name === "payment_reconcile_candidates") {
      return [
        {
          session_id: SESSION_A,
          provider: gateway.provider,
          external_id: paid.externalId,
        },
        {
          session_id: SESSION_B,
          provider: gateway.provider,
          external_id: unpaid.externalId,
        },
      ];
    }
    return {};
  };
  return { gateway: reader, rpc, calls };
}

const recorded = (calls: { name: string; args: Record<string, unknown> }[]) =>
  calls.filter((call) => call.name === "payment_reconcile_record").map((call) => call.args);

describe("reconcileSessions", () => {
  it("reports paid and unpaid sessions with the provider payment and amount", async () => {
    const { gateway, rpc, calls } = await setup();
    await reconcileSessions({
      gateway,
      rpc,
      expectedLivemode: false,
      signal: new AbortController().signal,
    });
    const [paid, unpaid] = recorded(calls);
    expect(paid).toMatchObject({
      p_session: SESSION_A,
      p_paid: true,
      p_amount_cents: 2500,
      p_currency: "EUR",
    });
    expect(String(paid?.["p_payment_ref"])).toMatch(/^pi_/);
    expect(unpaid).toMatchObject({ p_session: SESSION_B, p_paid: false, p_payment_ref: null });
  });

  it("records a check without a verdict when the livemode differs or the lookup fails", async () => {
    const mismatch = await setup();
    await reconcileSessions({
      gateway: mismatch.gateway,
      rpc: mismatch.rpc,
      expectedLivemode: true,
      signal: new AbortController().signal,
    });
    expect(recorded(mismatch.calls).map((args) => args["p_paid"])).toEqual([null, null]);
    expect(recorded(mismatch.calls).map((args) => args["p_livemode_mismatch"])).toEqual([
      true,
      true,
    ]);

    const broken = await setup(FakeFailure.ServerError);
    await reconcileSessions({
      gateway: broken.gateway,
      rpc: broken.rpc,
      expectedLivemode: false,
      signal: new AbortController().signal,
    });
    expect(recorded(broken.calls).map((args) => args["p_paid"])).toEqual([null, null]);
    expect(recorded(broken.calls).map((args) => args["p_livemode_mismatch"])).toEqual([
      false,
      false,
    ]);
  });

  it("does not call the provider or the database after an abort", async () => {
    const { gateway, rpc, calls } = await setup();
    const controller = new AbortController();
    controller.abort();
    await expect(
      reconcileSessions({ gateway, rpc, expectedLivemode: false, signal: controller.signal }),
    ).rejects.toThrow();
    expect(recorded(calls)).toEqual([]);
  });

  it("skips candidates of another provider", async () => {
    const { gateway, calls } = await setup();
    const rpc = async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      if (name === "payment_reconcile_candidates") {
        return [{ session_id: SESSION_A, provider: "other", external_id: "x" }];
      }
      return {};
    };
    await reconcileSessions({
      gateway,
      rpc,
      expectedLivemode: false,
      signal: new AbortController().signal,
    });
    expect(recorded(calls)).toEqual([]);
  });
});
