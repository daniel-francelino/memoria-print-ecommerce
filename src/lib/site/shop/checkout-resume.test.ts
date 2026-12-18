import { describe, expect, it, vi } from "vitest";
import { createFakePaymentGateway, FAKE_SESSION_URL } from "@/lib/shared/payments/fake";
import { resumeCheckout, type ResumeDeps } from "@/lib/site/shop/checkout-resume";

const ID = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const SESSION_A = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const SESSION_B = "1a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const HOUR = 60 * 60 * 1000;

const snapshot = (overrides: Record<string, unknown> = {}) => ({
  status: "ok",
  replayed: true,
  checkoutId: ID,
  sessionId: SESSION_A,
  sessionState: "open",
  sessionExternalId: null,
  sessionIdempotencyKey: `checkout:${ID}:a`,
  state: "awaiting_payment",
  orderState: "awaiting_payment",
  currency: "EUR",
  subtotalCents: 2000,
  shippingCents: 500,
  taxCents: 0,
  taxIncluded: false,
  totalCents: 2500,
  expiresAt: new Date(2 * HOUR).toISOString(),
  customerEmail: "a@b.pt",
  locale: "pt-BR",
  allowedMethods: ["card"],
  staleExternalIds: [],
  lines: [{ name: "Print", unitCents: 2000, quantity: 1 }],
  ...overrides,
});

const setup = (owned: unknown, renewed: unknown = null) => {
  const gateway = createFakePaymentGateway({ now: () => new Date(0) });
  const calls: string[] = [];
  const deps: ResumeDeps = {
    rpc: async (name) => {
      calls.push(name);
      return {};
    },
    gateway,
    now: () => new Date(0),
    successUrl: "https://shop.test/thanks",
    cancelUrl: "https://shop.test/cart",
    redirectHost: new URL(FAKE_SESSION_URL).hostname,
    loadOwned: vi.fn(async () => owned),
    renewSession: vi.fn(async () => renewed),
  };
  return { gateway, deps, calls };
};

const request = { tokenHash: "\\x11", checkoutId: ID };
const stripeSession = (key: string, expiresAt = new Date(HOUR)) => ({
  reference: { kind: "checkout" as const, id: SESSION_A },
  idempotencyKey: key,
  currency: "EUR",
  lines: [{ name: "Print", unitAmountCents: 2000, quantity: 1 }],
  shipping: { name: "Frete", amountCents: 500 },
  customerEmail: null,
  allowedMethods: ["card"],
  locale: null,
  expiresAt,
  successUrl: "https://shop.test/a",
  cancelUrl: "https://shop.test/b",
});

describe("resumeCheckout", () => {
  it("answers not found for a checkout the account does not own", async () => {
    const { deps } = setup(null);
    expect(await resumeCheckout(deps, request)).toMatchObject({ ok: false, code: "not_found" });
    const other = setup(snapshot({ checkoutId: SESSION_B }));
    expect(await resumeCheckout(other.deps, request)).toMatchObject({ code: "not_found" });
  });

  it("is keyed by the account token and checkout id, never by a public code", async () => {
    const { deps } = setup(snapshot());
    await resumeCheckout(deps, request);
    expect(deps.loadOwned).toHaveBeenCalledWith("\\x11", ID);
  });

  it("opens an unattached session without renewing and puts only the checkout id in success_url", async () => {
    const { gateway, deps } = setup(snapshot());
    const first = await resumeCheckout(deps, request);
    expect(first.ok).toBe(true);
    expect(deps.renewSession).not.toHaveBeenCalled();
    expect(gateway.sessionCount).toBe(1);
    expect(gateway.captured[0]?.successUrl).toBe(`https://shop.test/thanks?checkout=${ID}`);
    expect(gateway.captured[0]?.successUrl).not.toMatch(/code/);
  });

  it("replaces an open session through renew with the session it checked", async () => {
    const { gateway, deps } = setup(null);
    const first = await gateway.createCheckoutSession(stripeSession(`checkout:${ID}:a`));
    deps.loadOwned = vi.fn(async () => snapshot({ sessionExternalId: first.externalId }));
    deps.renewSession = vi.fn(async () =>
      snapshot({ sessionId: SESSION_B, sessionIdempotencyKey: `checkout:${ID}:b` }),
    );
    const outcome = await resumeCheckout(deps, request);
    expect(outcome.ok).toBe(true);
    expect((await gateway.retrieveSession(first.externalId)).status).toBe("expired");
    expect(deps.renewSession).toHaveBeenCalledWith("\\x11", ID, SESSION_A);
    expect(gateway.sessionCount).toBe(2);
  });

  it.each([
    ["the same session came back", { sessionId: SESSION_A }],
    [
      "another request already attached the new session",
      { sessionId: SESSION_B, sessionExternalId: "cs_other" },
    ],
  ])("opens no payable session when %s", async (_label, change) => {
    const { gateway, deps } = setup(null);
    const first = await gateway.createCheckoutSession(stripeSession(`checkout:${ID}:a`));
    deps.loadOwned = vi.fn(async () => snapshot({ sessionExternalId: first.externalId }));
    deps.renewSession = vi.fn(async () => snapshot(change));
    const outcome = await resumeCheckout(deps, request);
    expect(outcome.ok).toBe(false);
    expect(gateway.sessionCount).toBe(1);
  });

  it("expires the old session before creating a new one when the previous is dead", async () => {
    const { gateway, deps, calls } = setup(null);
    const first = await gateway.createCheckoutSession(stripeSession(`checkout:${ID}:a`));
    deps.loadOwned = vi.fn(async () =>
      snapshot({ sessionState: "expired", sessionExternalId: first.externalId }),
    );
    deps.renewSession = vi.fn(async () => {
      expect((await gateway.retrieveSession(first.externalId)).status).toBe("expired");
      return snapshot({ sessionId: SESSION_B, sessionIdempotencyKey: `checkout:${ID}:b` });
    });
    const outcome = await resumeCheckout(deps, request);
    expect(outcome.ok).toBe(true);
    expect(gateway.sessionCount).toBe(2);
    expect(calls).toEqual(["shop_checkout_attach"]);
  });

  it.each([
    ["total", { totalCents: 2600, subtotalCents: 2100 }],
    ["currency", { currency: "USD" }],
    ["shipping", { shippingCents: 400, totalCents: 2400 }],
    ["line price", { lines: [{ name: "Print", unitCents: 1000, quantity: 2 }] }],
    ["line name", { lines: [{ name: "Other", unitCents: 2000, quantity: 1 }] }],
    [
      "extra line",
      {
        lines: [
          { name: "Print", unitCents: 2000, quantity: 1 },
          { name: "B", unitCents: 1, quantity: 1 },
        ],
      },
    ],
  ])(
    "refuses a renewed snapshot whose %s differs from the stored checkout",
    async (_label, change) => {
      const { gateway, deps } = setup(null);
      const first = await gateway.createCheckoutSession(stripeSession(`checkout:${ID}:a`));
      deps.loadOwned = vi.fn(async () =>
        snapshot({ sessionState: "expired", sessionExternalId: first.externalId }),
      );
      deps.renewSession = vi.fn(async () =>
        snapshot({ sessionId: SESSION_B, sessionIdempotencyKey: `checkout:${ID}:b`, ...change }),
      );
      const outcome = await resumeCheckout(deps, request);
      expect(outcome.ok).toBe(false);
      expect(gateway.sessionCount).toBe(1);
    },
  );

  it("never creates a second session when the old one completed", async () => {
    const { gateway, deps } = setup(null);
    const first = await gateway.createCheckoutSession(stripeSession(`checkout:${ID}:a`));
    gateway.markPaid(first.externalId);
    deps.loadOwned = vi.fn(async () => snapshot({ sessionExternalId: first.externalId }));
    const outcome = await resumeCheckout(deps, request);
    expect(outcome.ok).toBe(false);
    expect(deps.renewSession).not.toHaveBeenCalled();
    expect(gateway.sessionCount).toBe(1);
  });

  it("restarts under 31 minutes left and refuses non-awaiting orders", async () => {
    const soon = setup(snapshot({ expiresAt: new Date(30 * 60_000).toISOString() }));
    expect(await resumeCheckout(soon.deps, request)).toMatchObject({
      ok: false,
      diagnostic: "attempt_expired",
    });
    expect(soon.gateway.sessionCount).toBe(0);
    const expired = setup(snapshot({ orderState: "expired", state: "expired" }));
    expect((await resumeCheckout(expired.deps, request)).ok).toBe(false);
    expect(expired.gateway.sessionCount).toBe(0);
  });

  it("rejects a snapshot whose totals do not add up", async () => {
    const { deps, gateway } = setup(snapshot({ totalCents: 9999 }));
    expect((await resumeCheckout(deps, request)).ok).toBe(false);
    expect(gateway.sessionCount).toBe(0);
  });
});
