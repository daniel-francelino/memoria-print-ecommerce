import { describe, expect, it } from "vitest";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";
import { runCartClaim, type CartClaimDeps } from "@/lib/site/shop/cart-claim";

const MARKET = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const OLD = "o".repeat(43);
const SESSION = "s".repeat(43);
const FRESH = "n".repeat(43);

const view = (overrides: Record<string, unknown> = {}) => ({
  marketId: MARKET,
  countryCode: "PT",
  currency: "EUR",
  revision: 4,
  expiresAt: "2027-01-01T00:00:00Z",
  items: [],
  merged: 2,
  dropped: 1,
  ...overrides,
});

type Step = unknown | Error;

const setup = (claim: Step | Step[], probe: Step = new Error("cart_not_found")) => {
  const calls: { name: string; args: ServiceRpcArgs }[] = [];
  const answers = Array.isArray(claim) ? [...claim] : [claim];
  let issued = 0;
  const deps: CartClaimDeps = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      const next = name === ServiceRpc.ShopCartClaim ? answers.shift() : probe;
      if (next instanceof Error) throw next;
      return next;
    },
    hash: async (token) => `\\x${token}`,
    newToken: () => (issued++ === 0 ? FRESH : "m".repeat(43)),
  };
  return { deps, calls };
};

describe("runCartClaim", () => {
  it("sends only hashes and returns the merged cart with its counters", async () => {
    const { deps, calls } = setup(view());
    const outcome = await runCartClaim(deps, { cartToken: OLD, sessionToken: SESSION });
    expect(calls[0]?.args).toEqual({
      p_token_hash: `\\x${OLD}`,
      p_session_hash: `\\x${SESSION}`,
      p_new_token_hash: `\\x${FRESH}`,
    });
    expect(outcome).toMatchObject({ ok: true, merged: 2, dropped: 1, adoptedToken: null });
    if (outcome.ok) {
      expect(outcome.cart?.revision).toBe(4);
      expect(outcome.cart).not.toHaveProperty("merged");
    }
  });

  it("passes no cart hash when there is no cart cookie and adopts the new token", async () => {
    const { deps, calls } = setup(view({ merged: 0, dropped: 0 }));
    const outcome = await runCartClaim(deps, { cartToken: null, sessionToken: SESSION });
    expect(calls[0]?.args["p_token_hash"]).toBeNull();
    expect(calls).toHaveLength(1);
    expect(outcome).toMatchObject({ ok: true, adoptedToken: FRESH });
  });

  it("adopts the new token when a stale cookie was replaced by the account cart", async () => {
    const { deps } = setup(view(), view());
    const outcome = await runCartClaim(deps, { cartToken: OLD, sessionToken: SESSION });
    expect(outcome).toMatchObject({ ok: true, adoptedToken: FRESH });
  });

  it("keeps the existing cookie when the new token was not attached", async () => {
    const { deps, calls } = setup(view());
    const outcome = await runCartClaim(deps, { cartToken: OLD, sessionToken: SESSION });
    expect(calls[1]?.name).toBe(ServiceRpc.ShopCartGet);
    expect(outcome).toMatchObject({ ok: true, adoptedToken: null });
  });

  it("answers an empty claim when neither cart exists and flags a stale cookie", async () => {
    const { deps } = setup(new Error("cart_not_found"));
    expect(await runCartClaim(deps, { cartToken: OLD, sessionToken: SESSION })).toMatchObject({
      ok: true,
      cart: null,
      staleCartCookie: true,
    });
    const again = setup(new Error("cart_not_found"));
    expect(
      await runCartClaim(again.deps, { cartToken: null, sessionToken: SESSION }),
    ).toMatchObject({ ok: true, cart: null, staleCartCookie: false });
  });

  it("retries once with another token on a token conflict", async () => {
    const { deps, calls } = setup([new Error("cart_token_conflict"), view()]);
    const outcome = await runCartClaim(deps, { cartToken: null, sessionToken: SESSION });
    expect(calls.map((c) => c.args["p_new_token_hash"])).toEqual([
      `\\x${FRESH}`,
      `\\x${"m".repeat(43)}`,
    ]);
    expect(outcome).toMatchObject({ ok: true, adoptedToken: "m".repeat(43) });
  });

  it.each([
    ["account_required", "account_required", "Entre na sua conta"],
    ["checkout_in_progress", "checkout_in_progress", "pagamento em andamento"],
    ["cart_token_invalid", "invalid", "identificação do carrinho"],
  ])("maps %s", async (raw, code, text) => {
    const { deps } = setup(new Error(raw));
    const outcome = await runCartClaim(deps, { cartToken: OLD, sessionToken: SESSION });
    expect(outcome).toMatchObject({ ok: false, code });
    if (!outcome.ok) expect(outcome.message).toContain(text);
  });

  it("fails closed on an unexpected database answer", async () => {
    const { deps } = setup({ nonsense: true });
    const outcome = await runCartClaim(deps, { cartToken: OLD, sessionToken: SESSION });
    expect(outcome).toMatchObject({ ok: false, code: "unavailable" });
  });
});
