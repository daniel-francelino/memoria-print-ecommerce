import { describe, expect, it } from "vitest";
import { createFakePaymentGateway, FAKE_SESSION_URL } from "@/lib/shared/payments/fake";
import { GatewayReferenceKind } from "@/lib/shared/payments/types";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";
import { runCustomOrderLink, type CustomLinkRequest } from "./custom-link";
import { customAttachInput, customLinkInput } from "./custom-link-types";

const ID = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const SESSION = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const DAY_MS = 24 * 60 * 60 * 1000;

const prepared = (overrides: Record<string, unknown> = {}) => ({
  session_id: SESSION,
  external_id: null,
  amount_cents: 12000,
  currency: "BRL",
  expires_at: new Date(DAY_MS).toISOString(),
  superseded_external_id: null,
  order_number: "OS-2027-0001",
  customer_email: "a@b.pt",
  language: "pt",
  ...overrides,
});

const request: CustomLinkRequest = { orderId: ID, actorId: ID, idem: "custom-link:1" };

const setup = (result: unknown, failPrepare = false) => {
  const gateway = createFakePaymentGateway({ now: () => new Date(0) });
  const calls: { name: string; args: ServiceRpcArgs }[] = [];
  const rpc = async (name: string, args: ServiceRpcArgs) => {
    calls.push({ name, args });
    if (name !== ServiceRpc.CustomOrderLinkPrepare) return {};
    if (failPrepare) throw new Error("quote_not_accepted");
    return result;
  };
  const deps = {
    rpc,
    gateway,
    now: () => new Date(0),
    successUrl: "https://shop.test/ok",
    cancelUrl: "https://shop.test/no",
    redirectHost: new URL(FAKE_SESSION_URL).hostname,
  };
  return { gateway, calls, deps };
};

describe("runCustomOrderLink", () => {
  it("charges exactly the amount the server derived, in its currency, as a receivable", async () => {
    const { gateway, deps, calls } = setup(prepared());
    const outcome = await runCustomOrderLink(deps, request);
    expect(outcome.ok).toBe(true);
    const sent = gateway.captured[0];
    expect(sent?.currency).toBe("BRL");
    expect(sent?.lines.reduce((sum, l) => sum + l.unitAmountCents * l.quantity, 0)).toBe(12000);
    expect(sent?.reference).toEqual({ kind: GatewayReferenceKind.Receivable, id: SESSION });
    expect(calls.map((c) => c.name)).toEqual([
      ServiceRpc.CustomOrderLinkPrepare,
      ServiceRpc.PaymentSessionAttach,
    ]);
    expect(Object.keys(calls[0]?.args ?? {}).sort()).toEqual(["p_actor", "p_idem", "p_order"]);
  });

  it("creates nothing at the gateway when the quote is not accepted", async () => {
    const { gateway, deps } = setup(null, true);
    await expect(runCustomOrderLink(deps, request)).rejects.toThrow("quote_not_accepted");
    expect(gateway.sessionCount).toBe(0);
  });

  it("refuses a link about to expire", async () => {
    const { gateway, deps } = setup(prepared({ expires_at: new Date(60_000).toISOString() }));
    const outcome = await runCustomOrderLink(deps, request);
    expect(outcome.ok).toBe(false);
    expect(gateway.sessionCount).toBe(0);
  });

  it("refuses an unusable database answer", async () => {
    const { gateway, deps } = setup(prepared({ amount_cents: 0 }));
    const outcome = await runCustomOrderLink(deps, request);
    expect(outcome.ok).toBe(false);
    expect(gateway.sessionCount).toBe(0);
  });
});

describe("custom order inputs", () => {
  it("accepts ids only and ignores any amount", () => {
    expect(customLinkInput.parse({ orderId: ID, attemptId: SESSION, amountCents: 1 })).toEqual({
      orderId: ID,
      attemptId: SESSION,
    });
    expect(customAttachInput.safeParse({ requestId: ID, orderId: ID, version: 0 }).success).toBe(
      false,
    );
  });
});

describe("runCustomOrderLink reissue", () => {
  it("fails closed when the superseded session cannot be expired", async () => {
    const { gateway, deps, calls } = setup(prepared({ superseded_external_id: "cs_old" }));
    const failing = {
      ...deps,
      gateway: Object.assign(Object.create(gateway), {
        expireSession: async () => {
          throw new Error("down");
        },
      }),
    };
    const outcome = await runCustomOrderLink(failing, request);
    expect(outcome.ok).toBe(false);
    expect(gateway.sessionCount).toBe(0);
    expect(calls.map((c) => c.name)).toEqual([ServiceRpc.CustomOrderLinkPrepare]);
  });

  it("expires the superseded session before issuing the new one", async () => {
    const { gateway, deps } = setup(prepared({ superseded_external_id: "cs_old" }));
    const order: string[] = [];
    const wrapped = Object.assign(Object.create(gateway), {
      expireSession: async () => {
        order.push("expire");
      },
      createCheckoutSession: async (input: Parameters<typeof gateway.createCheckoutSession>[0]) => {
        order.push("create");
        return gateway.createCheckoutSession(input);
      },
    });
    const outcome = await runCustomOrderLink({ ...deps, gateway: wrapped }, request);
    expect(outcome.ok).toBe(true);
    expect(order).toEqual(["expire", "create"]);
  });
});
