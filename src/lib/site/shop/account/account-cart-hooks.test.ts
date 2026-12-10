import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });

const NEW_ACCOUNT_TOKEN = "t".repeat(43);
const CART_TOKEN = "c".repeat(43);
const SIGN_IN_EXPIRES = "2999-01-01T00:00:00Z";

const state = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  deleted: [] as string[],
  rpcCalls: [] as { name: string; args: Record<string, unknown> }[],
  claimFails: false,
}));

vi.mock("@tanstack/react-start", () => {
  const chain: Record<string, unknown> = {};
  chain["validator"] = () => chain;
  chain["handler"] = (fn: unknown) => fn;
  return { createServerFn: () => chain };
});

vi.mock("@tanstack/react-start/server", () => ({
  getCookie: (name: string) => state.cookies.get(name),
  setCookie: (name: string, value: string) => state.cookies.set(name, value),
  deleteCookie: (name: string) => {
    state.deleted.push(name);
    state.cookies.delete(name);
  },
  getRequestHeader: () => undefined,
  getRequestUrl: () => new URL("http://localhost"),
  setResponseHeader: () => undefined,
}));

vi.mock("@/lib/shared/supabase/service.server", async (original) => ({
  ...(await original<object>()),
  serviceRpc: async (name: string, args: Record<string, unknown>) => {
    state.rpcCalls.push({ name, args });
    if (state.claimFails) throw new Error("database exploded");
    return {};
  },
}));

vi.mock("@/lib/site/public/published-read", () => ({
  readCached: async () => ({ kind: "none" }),
}));

vi.mock("@/lib/site/shop/account/account-server.server", () => ({
  buildDeps: () => ({}),
  callerOf: async () => ({ ipHash: "x" }),
  finishRotation: async () => ({ ok: true }),
  refused: () => ({ ok: false }),
}));

vi.mock("@/lib/site/shop/account/account", () => ({
  runAccountCodeRequest: async () => ({ ok: true }),
  runAccountCodeVerify: async () => ({
    ok: true,
    token: NEW_ACCOUNT_TOKEN,
    expiresAt: SIGN_IN_EXPIRES,
    next: "done",
  }),
  runAccountSession: async () => ({ view: { signedIn: false }, stale: false }),
  runAccountSignOut: async () => ({ ok: true }),
}));

vi.mock("@/lib/site/shop/account/account-credentials", () => ({
  runPasswordSignIn: async () => ({
    ok: true,
    token: NEW_ACCOUNT_TOKEN,
    expiresAt: SIGN_IN_EXPIRES,
  }),
  runRemoveCredential: async () => ({ ok: true }),
  runRequestStepUp: async () => ({ ok: true }),
  runSetPassword: async () => ({ ok: true }),
  runVerifyStepUp: async () => ({ ok: true }),
}));

const call = <T>(fn: unknown, data?: unknown) =>
  (fn as (input: { data: unknown }) => Promise<T>)({ data });

const load = () => import("@/lib/site/shop/account/account.functions");

beforeEach(() => {
  state.cookies.clear();
  state.deleted.length = 0;
  state.rpcCalls.length = 0;
  state.claimFails = false;
  state.cookies.set("mp_cart", CART_TOKEN);
  state.cookies.set("mp_account", "p".repeat(43));
});

describe("sign-out", () => {
  it("clears the account cookie and the cart cookie", async () => {
    const { signOutAccount } = await load();
    const result = await call<{ ok: boolean }>(signOutAccount);
    expect(result.ok).toBe(true);
    expect(state.deleted).toEqual(expect.arrayContaining(["mp_account", "mp_cart"]));
    expect(state.cookies.has("mp_cart")).toBe(false);
  });
});

describe("claim after sign-in", () => {
  const verifyInput = { email: "a@b.pt", code: "123456", purpose: "login" };

  it("claims the bag with the new session after a verified code", async () => {
    const { verifyAccountCode } = await load();
    const result = await call<{ ok: boolean; next?: string }>(verifyAccountCode, verifyInput);
    expect(result).toMatchObject({ ok: true, next: "done" });
    const claim = state.rpcCalls.find((c) => c.name === "shop_cart_claim");
    expect(claim).toBeDefined();
    expect(String(claim?.args["p_session_hash"])).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(state.cookies.get("mp_account")).toBe(NEW_ACCOUNT_TOKEN);
  });

  it("does not fail the code login when the claim fails", async () => {
    state.claimFails = true;
    const { verifyAccountCode } = await load();
    const result = await call<{ ok: boolean }>(verifyAccountCode, verifyInput);
    expect(result.ok).toBe(true);
    expect(state.cookies.get("mp_account")).toBe(NEW_ACCOUNT_TOKEN);
  });

  it("does not fail the password login when the claim fails", async () => {
    state.claimFails = true;
    const { signInWithPassword } = await load();
    const result = await call<{ ok: boolean }>(signInWithPassword, {
      email: "a@b.pt",
      password: "secret-password",
    });
    expect(result.ok).toBe(true);
    expect(state.rpcCalls.some((c) => c.name === "shop_cart_claim")).toBe(true);
  });
});
