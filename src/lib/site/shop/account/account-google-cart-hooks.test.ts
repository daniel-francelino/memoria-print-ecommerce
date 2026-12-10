import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });

const NEW_ACCOUNT_TOKEN = "t".repeat(43);
const CART_TOKEN = "c".repeat(43);
const SIGN_IN_EXPIRES = "2999-01-01T00:00:00Z";
const CLAIM_RPC = "shop_cart_claim";

const state = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  rpcCalls: [] as { name: string; args: Record<string, unknown> }[],
  claimFails: false,
  callback: { kind: "signed_in" } as { kind: string; [key: string]: unknown },
  linkVerify: { ok: true } as { ok: boolean; [key: string]: unknown },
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
  deleteCookie: (name: string) => state.cookies.delete(name),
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
  callerWithoutOriginCheck: async () => ({ ipHash: "x" }),
  secretOf: () => null,
}));

vi.mock("@/lib/site/shop/account/account-google", async (original) => ({
  ...(await original<object>()),
  runGoogleCallback: async () => state.callback,
  runGoogleLinkVerify: async () => state.linkVerify,
}));

const callbackRequest = () =>
  new Request("http://localhost/account/google/callback?code=a&state=b");

beforeEach(() => {
  state.cookies.clear();
  state.rpcCalls.length = 0;
  state.claimFails = false;
  state.callback = {
    kind: "signed_in",
    token: NEW_ACCOUNT_TOKEN,
    expiresAt: SIGN_IN_EXPIRES,
    next: "",
  };
  state.linkVerify = {
    ok: true,
    token: NEW_ACCOUNT_TOKEN,
    expiresAt: SIGN_IN_EXPIRES,
    next: "done",
  };
  state.cookies.set("mp_cart", CART_TOKEN);
});

const invoke = <T>(fn: unknown, data?: unknown) =>
  (fn as (input: { data: unknown }) => Promise<T>)({ data });

const claims = () => state.rpcCalls.filter((entry) => entry.name === CLAIM_RPC);

describe("google callback claim hook", () => {
  const load = () => import("@/lib/site/shop/account/account-google-server.server");

  it("claims the bag with the new session after a Google sign-in", async () => {
    const { handleGoogleCallback } = await load();
    const response = await handleGoogleCallback(callbackRequest());
    expect(response.status).toBe(302);
    expect(claims()).toHaveLength(1);
    expect(String(claims()[0]?.args["p_session_hash"])).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(state.cookies.get("mp_account")).toBe(NEW_ACCOUNT_TOKEN);
  });

  it("does not fail the sign-in when the claim fails", async () => {
    state.claimFails = true;
    const { handleGoogleCallback } = await load();
    const response = await handleGoogleCallback(callbackRequest());
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).not.toContain("error=oauth");
    expect(state.cookies.get("mp_account")).toBe(NEW_ACCOUNT_TOKEN);
  });

  it.each([{ kind: "linked" }, { kind: "pending", cookie: "x" }, { kind: "error" }])(
    "does not claim for a $kind callback",
    async (result) => {
      state.callback = result;
      const { handleGoogleCallback } = await load();
      await handleGoogleCallback(callbackRequest());
      expect(claims()).toHaveLength(0);
    },
  );
});

describe("google link verify claim hook", () => {
  const load = () => import("@/lib/site/shop/account/account-google.functions");
  const call = async () => {
    const { verifyGoogleLinkCode } = await load();
    return invoke<unknown>(verifyGoogleLinkCode, { code: "123456" });
  };

  it("claims the bag with the new session after a verified link code", async () => {
    expect(await call()).toMatchObject({ ok: true, next: "done" });
    expect(claims()).toHaveLength(1);
    expect(state.cookies.get("mp_account")).toBe(NEW_ACCOUNT_TOKEN);
  });

  it("does not fail the link verification when the claim fails", async () => {
    state.claimFails = true;
    expect(await call()).toMatchObject({ ok: true });
    expect(state.cookies.get("mp_account")).toBe(NEW_ACCOUNT_TOKEN);
  });

  it("does not claim when the code is wrong", async () => {
    state.linkVerify = { ok: false, message: "invalid" };
    expect(await call()).toMatchObject({ ok: false });
    expect(claims()).toHaveLength(0);
  });
});
