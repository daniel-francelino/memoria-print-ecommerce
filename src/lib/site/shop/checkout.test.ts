import { describe, expect, it, vi } from "vitest";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import { buildSessionForm } from "@/lib/shared/payments/stripe/requests";
import {
  createFakePaymentGateway,
  FAKE_SESSION_URL,
  FakeFailure,
} from "@/lib/shared/payments/fake";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";
import { runCheckout, type CheckoutRequest } from "@/lib/site/shop/checkout";
import { ATTEMPT_EXPIRED_DIAGNOSTIC } from "@/lib/site/shop/checkout-types";

const ID = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const SESSION = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const LIFETIME_MS = 31 * 60 * 1000;

const snapshot = (overrides: Record<string, unknown> = {}) => ({
  status: "ok",
  replayed: false,
  checkoutId: ID,
  sessionId: SESSION,
  sessionState: "created",
  sessionExternalId: null,
  sessionIdempotencyKey: `checkout:${ID}`,
  state: "created",
  currency: "EUR",
  subtotalCents: 2 * 1500 + 2200,
  shippingCents: 900,
  taxCents: 0,
  taxIncluded: false,
  totalCents: 2 * 1500 + 2200 + 900,
  expiresAt: new Date(LIFETIME_MS).toISOString(),
  customerEmail: "a@b.pt",
  locale: "pt-BR",
  allowedMethods: ["card"],
  staleExternalIds: [],
  lines: [
    { name: "Print A", unitCents: 1500, quantity: 2 },
    { name: "Print B", unitCents: 2200, quantity: 1 },
  ],
  ...overrides,
});

const request: CheckoutRequest = {
  sessionHash: "\\x" + "22".repeat(32),
  tokenHash: "\\x" + "11".repeat(32),
  revision: 3,
  idem: "idem-1",
  ipHash: null,
  input: {
    attemptId: ID,
    language: "pt",
    termsVersionId: ID,
    termsAccepted: true,
    shipTo: {
      firstName: "Ana",
      lastName: "Silva",
      line1: "Rua 1",
      city: "Lisboa",
      postalCode: "1000-001",
      country: "PT",
    },
    customer: {},
  },
};

const setup = (begun: unknown, failure?: FakeFailure) => {
  const gateway = createFakePaymentGateway({
    now: () => new Date(0),
    ...(failure ? { failure } : {}),
  });
  const calls: { name: string; args: ServiceRpcArgs }[] = [];
  const rpc = async (name: string, args: ServiceRpcArgs) => {
    calls.push({ name, args });
    return name === ServiceRpc.ShopCheckoutBeginAccount ? begun : {};
  };
  const deps = {
    rpc,
    gateway,
    now: () => new Date(0),
    successUrl: "https://shop.test/shop/thanks",
    cancelUrl: "https://shop.test/shop/cart",
    redirectHost: new URL(FAKE_SESSION_URL).hostname,
  };
  return { gateway, calls, deps };
};

describe("runCheckout", () => {
  it("sends the gateway exactly the total stored on the checkout", async () => {
    const stored = snapshot();
    const { gateway, deps, calls } = setup(stored);
    const outcome = await runCheckout(deps, request);
    expect(outcome.ok).toBe(true);
    const sent = gateway.captured[0];
    expect(sent).toBeDefined();
    const lines = (sent?.lines ?? []).reduce((sum, l) => sum + l.unitAmountCents * l.quantity, 0);
    expect(lines + (sent?.shipping?.amountCents ?? 0)).toBe(stored.totalCents);
    expect(sent?.currency).toBe(stored.currency);
    expect(calls.map((c) => c.name)).toEqual([
      ServiceRpc.ShopCheckoutBeginAccount,
      ServiceRpc.ShopCheckoutAttach,
    ]);
    expect(calls[1]?.args).toMatchObject({ p_checkout: ID });
  });

  it("never forwards client amounts to begin", async () => {
    const { deps, calls } = setup(snapshot());
    await runCheckout(deps, request);
    expect(Object.keys(calls[0]?.args ?? {}).sort()).toEqual([
      "p_customer",
      "p_idem",
      "p_ip_hash",
      "p_revision",
      "p_session_hash",
      "p_ship_to",
      "p_terms_accepted",
      "p_terms_version",
      "p_token_hash",
    ]);
  });

  it("sends the chosen method and the expected shipping only for comparison", async () => {
    const { deps, calls } = setup(snapshot());
    const chosen = {
      ...request,
      input: { ...request.input, shipment: { method: "fake-express", expectedShippingCents: 900 } },
    };
    await runCheckout(deps, chosen);
    expect(calls[0]?.args).toMatchObject({
      p_shipment_method: "fake-express",
      p_expected_shipping_cents: 900,
    });
  });

  it("surfaces the shipping errors with a code the UI can handle", async () => {
    for (const code of [
      "shipping_price_changed",
      "shipping_quote_stale",
      "shipping_method_unavailable",
    ]) {
      const { deps } = setup(snapshot());
      const failing = {
        ...deps,
        rpc: async () => {
          throw new Error(code);
        },
      };
      expect(await runCheckout(failing, request)).toMatchObject({ ok: false, code });
    }
  });

  it("never sends the client e-mail to begin and shows the checkout e-mail to the gateway", async () => {
    const { gateway, deps, calls } = setup(snapshot({ customerEmail: "account@b.pt" }));
    const hostile = {
      ...request,
      input: {
        ...request.input,
        customer: { phone: "+351123" },
      },
    };
    await runCheckout(deps, hostile);
    expect(calls[0]?.args["p_customer"]).toEqual({ name: "Ana Silva", phone: "+351123" });
    expect(JSON.stringify(calls[0]?.args)).not.toContain("other@evil.pt");
    expect(calls[0]?.args["p_session_hash"]).toBe(request.sessionHash);
    expect(gateway.captured[0]?.customerEmail).toBe("account@b.pt");
  });

  it.each([
    ["account_required", "Entre na sua conta"],
    ["cart_not_claimed", "não está associado"],
    ["checkout_in_progress", "pagamento em andamento"],
    ["checkout_idempotency_conflict", "outro carrinho"],
    ["checkout_customer_invalid", "nome e o e-mail"],
  ])("maps the begin error %s to a user message without a session", async (code, text) => {
    const { gateway, calls } = setup(snapshot());
    const failing = {
      rpc: async () => {
        throw new Error(code);
      },
      gateway,
      now: () => new Date(0),
      successUrl: "https://shop.test/a",
      cancelUrl: "https://shop.test/b",
    };
    const outcome = await runCheckout(failing, request);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.message).toContain(text);
    expect(gateway.sessionCount).toBe(0);
    expect(calls).toEqual([]);
  });

  it("refuses a snapshot whose lines do not add up to the total", async () => {
    const { gateway, deps } = setup(snapshot({ totalCents: 1 + 2 * 1500 + 2200 + 900 }));
    const outcome = await runCheckout(deps, request);
    expect(outcome.ok).toBe(false);
    expect(gateway.sessionCount).toBe(0);
  });

  it("answers the weekly cap without opening a session", async () => {
    const { gateway, deps } = setup({ status: "cap_reached" });
    const outcome = await runCheckout(deps, request);
    expect(outcome.ok).toBe(false);
    expect(gateway.sessionCount).toBe(0);
  });

  it("keeps the checkout recoverable when the gateway fails with an unknown outcome", async () => {
    const { deps, calls } = setup(snapshot(), FakeFailure.Timeout);
    const outcome = await runCheckout(deps, request);
    expect(outcome.ok).toBe(false);
    expect(calls.map((c) => c.name)).toEqual([ServiceRpc.ShopCheckoutBeginAccount]);
  });

  it("marks the session failed only on a definitive gateway rejection", async () => {
    const { deps, calls } = setup(snapshot(), FakeFailure.ClientError);
    const outcome = await runCheckout(deps, request);
    expect(outcome.ok).toBe(false);
    expect(calls[1]).toMatchObject({
      name: ServiceRpc.ShopCheckoutAttach,
      args: { p_failed: true },
    });
  });

  it("answers a settled checkout without opening a session", async () => {
    const { gateway, deps } = setup(snapshot({ state: "paid" }));
    const outcome = await runCheckout(deps, request);
    expect(outcome).toMatchObject({ ok: true, url: null });
    expect(gateway.sessionCount).toBe(0);
  });

  it("does not reopen an expired checkout", async () => {
    const { gateway, deps } = setup(snapshot({ state: "expired" }));
    const outcome = await runCheckout(deps, request);
    expect(outcome.ok).toBe(false);
    expect(gateway.sessionCount).toBe(0);
  });

  it("refuses to open a session too close to expiry", async () => {
    const { gateway, deps } = setup(
      snapshot({ expiresAt: new Date(10 * 60 * 1000).toISOString() }),
    );
    const outcome = await runCheckout(deps, request);
    expect(outcome).toMatchObject({ ok: false, diagnostic: ATTEMPT_EXPIRED_DIAGNOSTIC });
    expect(gateway.sessionCount).toBe(0);
  });

  it("flags a replayed checkout that already expired so the form starts a new attempt", async () => {
    const { deps } = setup(snapshot());
    const failing = {
      ...deps,
      rpc: async () => {
        throw new Error("checkout_expired");
      },
    };
    expect(await runCheckout(failing, request)).toMatchObject({
      ok: false,
      diagnostic: ATTEMPT_EXPIRED_DIAGNOSTIC,
    });
  });

  it("never marks the session failed on an idempotency conflict", async () => {
    const { deps, calls } = setup(snapshot());
    const failing = {
      ...deps,
      gateway: {
        ...deps.gateway,
        createCheckoutSession: async () => {
          throw new PaymentError(PaymentErrorCode.IdempotencyConflict, { status: 400 });
        },
      },
    };
    const outcome = await runCheckout(failing, request);
    expect(outcome.ok).toBe(false);
    expect(calls.map((c) => c.name)).toEqual([ServiceRpc.ShopCheckoutBeginAccount]);
  });
});

describe("runCheckout with an awaiting order", () => {
  const awaiting = (overrides: Record<string, unknown> = {}) =>
    snapshot({ orderState: "awaiting_payment", ...overrides });

  it("sends ids only in metadata and client reference, and no code in success_url", async () => {
    const { gateway, deps } = setup(awaiting());
    await runCheckout(deps, request);
    const sent = gateway.captured[0];
    expect(sent?.checkoutId).toBe(ID);
    if (!sent) throw new Error("no session sent");
    const form = buildSessionForm(sent, { now: new Date(0) });
    expect(form.get("metadata[checkout_id]")).toBe(ID);
    expect(form.get("payment_intent_data[metadata][checkout_id]")).toBe(ID);
    expect(form.get("client_reference_id")).toBe(`checkout_${SESSION}`);
    const metadata = [...form.entries()].filter(([key]) => key.includes("metadata"));
    for (const [, value] of metadata) {
      expect(value).toMatch(/^[0-9a-f-]{36}$|^checkout$/);
    }
    expect(form.get("success_url")).toBe(`${deps.successUrl}?checkout=${ID}`);
    expect(form.get("success_url")).not.toMatch(/public_code|code=/);
  });

  it("does not add the checkout id for a legacy checkout", async () => {
    const { gateway, deps } = setup(snapshot());
    await runCheckout(deps, request);
    expect(gateway.captured[0]?.checkoutId).toBeUndefined();
  });

  it("keeps the session expiry equal to the database expiry and under the Stripe maximum", async () => {
    const { gateway, deps } = setup(awaiting({ expiresAt: new Date(1435 * 60_000).toISOString() }));
    await runCheckout(deps, request);
    expect(gateway.captured[0]?.expiresAt.getTime()).toBe(1435 * 60_000);
    const late = setup(awaiting({ expiresAt: new Date(24 * 60 * 60_000).toISOString() }));
    await runCheckout(late.deps, request);
    expect(late.gateway.captured[0]?.expiresAt.getTime()).toBe(1435 * 60_000);
  });

  it("opens the session with card and wallets only", async () => {
    const { gateway, deps } = setup(awaiting({ allowedMethods: ["card", "mb_way", "multibanco"] }));
    await runCheckout(deps, request);
    expect(gateway.captured[0]?.allowedMethods).toEqual(["card"]);
    const delayed = setup(awaiting({ allowedMethods: ["mb_way", "multibanco"] }));
    const outcome = await runCheckout(delayed.deps, request);
    expect(outcome.ok).toBe(false);
    expect(delayed.gateway.sessionCount).toBe(0);
  });

  it("expires the stale sessions at Stripe, tolerating 404 and completed ones", async () => {
    const { gateway } = setup(awaiting());
    const open = await gateway.createCheckoutSession({
      reference: { kind: "checkout", id: "old-1" },
      idempotencyKey: "old-1",
      currency: "EUR",
      lines: [{ name: "Print", unitAmountCents: 100, quantity: 1 }],
      shipping: null,
      customerEmail: null,
      allowedMethods: ["card"],
      locale: null,
      expiresAt: new Date(LIFETIME_MS),
      successUrl: "https://shop.test/a",
      cancelUrl: "https://shop.test/b",
    });
    const paid = await gateway.createCheckoutSession({
      reference: { kind: "checkout", id: "old-2" },
      idempotencyKey: "old-2",
      currency: "EUR",
      lines: [{ name: "Print", unitAmountCents: 100, quantity: 1 }],
      shipping: null,
      customerEmail: null,
      allowedMethods: ["card"],
      locale: null,
      expiresAt: new Date(LIFETIME_MS),
      successUrl: "https://shop.test/a",
      cancelUrl: "https://shop.test/b",
    });
    gateway.markPaid(paid.externalId);
    const begun = awaiting({
      staleExternalIds: [open.externalId, paid.externalId, "cs_test_gone"],
    });
    const again = setup(begun);
    const outcome = await runCheckout({ ...again.deps, gateway }, request);
    expect(outcome.ok).toBe(true);
    expect((await gateway.retrieveSession(open.externalId)).status).toBe("expired");
    expect((await gateway.retrieveSession(paid.externalId)).status).toBe("complete");
  });

  it("schedules a retry job for superseded sessions that Stripe could not expire", async () => {
    const { gateway, deps, calls } = setup(awaiting({ staleExternalIds: ["cs_test_fake9"] }));
    vi.spyOn(gateway, "retrieveSession").mockImplementation(async (id) => {
      if (id === "cs_test_fake9") throw new PaymentError(PaymentErrorCode.Api5xx, { status: 503 });
      throw new PaymentError(PaymentErrorCode.Api4xx, { status: 404 });
    });
    await runCheckout(deps, request);
    const enqueue = calls.find((call) => call.name === ServiceRpc.JobsEnqueue);
    expect(enqueue?.args).toMatchObject({
      p_kind: "shop.expire_stale",
      p_payload: { externalIds: ["cs_test_fake9"] },
    });
  });

  it("schedules nothing when the stale sessions expired or are gone", async () => {
    const { deps, calls } = setup(awaiting({ staleExternalIds: ["cs_test_gone"] }));
    await runCheckout(deps, request);
    expect(calls.map((call) => call.name)).not.toContain(ServiceRpc.JobsEnqueue);
  });
});
