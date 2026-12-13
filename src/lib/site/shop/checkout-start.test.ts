import { describe, expect, it, vi } from "vitest";
import type { CartClaimOutcome } from "@/lib/site/shop/cart-claim";
import {
  decideCheckoutGate,
  prepareCheckout,
  type CheckoutStartDeps,
} from "@/lib/site/shop/checkout-start";
import type { CheckoutStart } from "@/lib/site/shop/checkout-types";

const ID = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const SESSION = "s".repeat(43);
const CART = "c".repeat(43);

const data: CheckoutStart = {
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
};

const cart = {
  marketId: ID,
  countryCode: "PT",
  currency: "EUR",
  revision: 7,
  expiresAt: "2027-01-01T00:00:00Z",
  items: [],
};

const claimed = (overrides: Partial<Extract<CartClaimOutcome, { ok: true }>> = {}) =>
  ({
    ok: true,
    cart,
    merged: 0,
    dropped: 0,
    adoptedToken: null,
    staleCartCookie: false,
    ...overrides,
  }) as CartClaimOutcome;

const setup = (
  outcome: CartClaimOutcome,
  options: {
    session?: string | null;
    allow?: boolean;
    allowAccount?: boolean;
    cartToken?: string | null;
  } = {},
) => {
  const claim = vi.fn(async () => ({
    outcome,
    cartToken: options.cartToken === undefined ? CART : options.cartToken,
  }));
  const allowAccount = vi.fn(async (_key: string) => options.allowAccount ?? true);
  const allowCart = vi.fn(async (_key: string) => options.allow ?? true);
  const deps: CheckoutStartDeps = {
    sessionToken: options.session === undefined ? SESSION : options.session,
    claim,
    hash: async (value) => `h(${value})`,
    toBytea: (hex) => `\\x${hex}`,
    allowAccount,
    allowCart,
  };
  return { deps, claim, allowAccount, allowCart };
};

describe("prepareCheckout", () => {
  it("answers account_required without claiming or opening anything when signed out", async () => {
    const { deps, claim, allowAccount } = setup(claimed(), { session: null });
    const result = await prepareCheckout(deps, { data, ipHashHex: "ip" });
    expect(result).toMatchObject({ ok: false, code: "account_required" });
    expect(claim).not.toHaveBeenCalled();
    expect(allowAccount).not.toHaveBeenCalled();
  });

  it("rate limits per account before claiming", async () => {
    const { deps, claim, allowAccount } = setup(claimed(), { allowAccount: false });
    const result = await prepareCheckout(deps, { data, ipHashHex: "ip" });
    expect(result).toMatchObject({ ok: false, code: "unavailable" });
    expect(allowAccount).toHaveBeenCalledWith(`h(${SESSION})`);
    expect(claim).not.toHaveBeenCalled();
  });

  it("keys the cart limit on the account cart, not on the cookie handle", async () => {
    const first = setup(claimed(), { cartToken: "handle-a" });
    const second = setup(claimed(), { cartToken: "handle-b" });
    await prepareCheckout(first.deps, { data, ipHashHex: "ip" });
    await prepareCheckout(second.deps, { data, ipHashHex: "ip" });
    expect(first.allowCart.mock.calls[0]).toEqual(second.allowCart.mock.calls[0]);
    expect(first.allowCart.mock.calls[0]?.[0]).not.toContain("handle-a");
  });

  it.each([
    ["merged", { merged: 1 }],
    ["dropped", { dropped: 2 }],
  ])("fails with cart_changed when the claim %s items", async (_name, change) => {
    const { deps, allowCart } = setup(claimed(change));
    const result = await prepareCheckout(deps, { data, ipHashHex: "ip" });
    expect(result).toMatchObject({ ok: false, code: "cart_changed" });
    expect(allowCart).not.toHaveBeenCalled();
  });

  it("claims first and builds the request from the claimed cart, never from the client", async () => {
    const { deps, claim } = setup(claimed());
    const result = await prepareCheckout(deps, { data, ipHashHex: "ip" });
    expect(claim).toHaveBeenCalledWith(SESSION);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.request).toMatchObject({
      sessionHash: `\\xh(${SESSION})`,
      tokenHash: `\\xh(${CART})`,
      revision: 7,
      ipHash: "\\xip",
      idem: `h(h(${CART}):7:${ID})`,
    });
  });

  it("uses the token adopted by the claim", async () => {
    const adopted = "a".repeat(43);
    const { deps } = setup(claimed({ adoptedToken: adopted }), { cartToken: adopted });
    const result = await prepareCheckout(deps, { data, ipHashHex: "ip" });
    expect(result.ok && result.request.tokenHash).toBe(`\\xh(${adopted})`);
  });

  it("stops with the claim failure, for example a payment in progress", async () => {
    const failure: CartClaimOutcome = {
      ok: false,
      code: "invalid",
      message: "Há um pagamento em andamento para este carrinho. Aguarde a confirmação.",
    };
    const { deps } = setup(failure);
    expect(await prepareCheckout(deps, { data, ipHashHex: "ip" })).toEqual(failure);
  });

  it("reports a missing cart when the claim finds nothing", async () => {
    const { deps } = setup(claimed({ cart: null }), { cartToken: null });
    expect(await prepareCheckout(deps, { data, ipHashHex: "ip" })).toMatchObject({
      ok: false,
      message: "Carrinho não encontrado.",
    });
  });

  it("applies the per-cart rate limit after the claim", async () => {
    const { deps } = setup(claimed(), { allow: false });
    expect(await prepareCheckout(deps, { data, ipHashHex: "ip" })).toMatchObject({
      ok: false,
      code: "unavailable",
    });
  });
});

describe("decideCheckoutGate", () => {
  it("allows signed-in sessions and blocks the rest", () => {
    expect(decideCheckoutGate({ signedIn: true })).toEqual({ allow: true });
    expect(decideCheckoutGate({ signedIn: false })).toEqual({
      allow: false,
      reason: "account_required",
    });
  });
});
