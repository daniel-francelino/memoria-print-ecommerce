import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  ACCOUNT_MIN_MS,
  AccountFailure,
  GLOBAL_REQUEST_KEY,
  REQUEST_GLOBAL_PER_HOUR,
  codeHmacHex,
  generateCode,
  runAccountCodeRequest,
  runAccountCodeVerify,
  runAccountSession,
  runAccountSignOut,
  uaLabelOf,
  type AccountDeps,
} from "@/lib/site/shop/account/account";
import {
  ACCOUNT_INVALID_MESSAGE,
  accountCodeRequestMessage,
} from "@/lib/site/shop/account/account-types";

const caller = {
  ipHash: "ab".repeat(32),
  ipBlockHash: null,
  ipBytea: `\\x${"ab".repeat(32)}`,
  uaLabel: "Chrome on Windows",
  country: "PT",
};
const request = { email: " Ana@Example.PT ", purpose: "login" as const };
const verify = { email: "ana@example.pt", code: "123456", purpose: "login" as const };
const CODE_ID = "11111111-1111-4111-8111-111111111111";
const EXPIRES = "2027-01-01T12:10:00Z";
const stored = {
  status: "stored",
  ttlMinutes: 10,
  codeId: CODE_ID,
  expiresAt: EXPIRES,
  locale: "pt",
};
const skipped = { status: "skipped", ttlMinutes: 10 };

const makeDeps = (answer: unknown, overrides: Partial<AccountDeps> = {}) => {
  const rpc = vi.fn(
    async (_name: string, _args: Record<string, unknown>): Promise<unknown> => answer,
  );
  const deps: AccountDeps = {
    secretProblem: () => null,
    rpc,
    allowed: vi.fn(async () => true),
    hmac: async (value) => `h:${value}`,
    codeHash: async (email, purpose, code) => `\\x${email}|${purpose}|${code}`,
    newCode: () => "654321",
    newToken: () => "T".repeat(43),
    tokenHash: async (token) => `\\xhash-${token}`,
    sleep: vi.fn(async () => undefined),
    now: () => 0,
    fail: vi.fn(),
    ...overrides,
  };
  return { deps, rpc };
};

describe("generateCode", () => {
  it("returns six digits, zero padded", () => {
    expect(generateCode(() => new Uint32Array([42]))).toBe("000042");
    expect(generateCode(() => new Uint32Array([123456789]))).toMatch(/^[0-9]{6}$/);
  });

  it("rejects values above the unbiased limit and draws again", () => {
    const draws = [4294967295, 4294000000, 7];
    const random = vi.fn(() => new Uint32Array([draws.shift() ?? 0]));
    expect(generateCode(random)).toBe("000007");
    expect(random).toHaveBeenCalledTimes(3);
  });

  it("works with the real generator", () => {
    expect(generateCode()).toMatch(/^[0-9]{6}$/);
  });
});

describe("codeHmacHex", () => {
  it("is 32 bytes of hex and depends on secret, e-mail, purpose and code", async () => {
    const base = await codeHmacHex("s1", "a@b.pt", "login", "123456");
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(await codeHmacHex("s1", " A@B.pt ", "login", "123456")).toBe(base);
    expect(await codeHmacHex("s2", "a@b.pt", "login", "123456")).not.toBe(base);
    expect(await codeHmacHex("s1", "c@b.pt", "login", "123456")).not.toBe(base);
    expect(await codeHmacHex("s1", "a@b.pt", "login", "123457")).not.toBe(base);
  });
});

describe("uaLabelOf", () => {
  it("builds a coarse label", () => {
    expect(
      uaLabelOf(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
      ),
    ).toBe("Chrome on Windows");
    expect(uaLabelOf("")).toBeNull();
    expect(uaLabelOf(null)).toBeNull();
  });
});

describe("runAccountCodeRequest", () => {
  it("answers the same for stored and skipped and enqueues the plain code only when stored", async () => {
    const a = makeDeps(stored);
    const b = makeDeps(skipped);
    const first = await runAccountCodeRequest(a.deps, caller, request);
    const second = await runAccountCodeRequest(b.deps, caller, request);
    expect(first).toEqual(second);
    expect(first).toEqual({ ok: true, message: accountCodeRequestMessage(10) });
    const enqueue = a.rpc.mock.calls.find(([name]) => name === ServiceRpc.JobsEnqueue);
    expect(enqueue?.[1]).toMatchObject({
      p_kind: "email.send",
      p_dedupe_key: `email.send:account_code:${CODE_ID}`,
      p_payload: { template: "account_code", to: "ana@example.pt", code: "654321" },
    });
    expect(b.rpc.mock.calls.some(([name]) => name === ServiceRpc.JobsEnqueue)).toBe(false);
  });

  it("requests a reset code with the reset purpose in the RPC and in the hash", async () => {
    const { deps, rpc } = makeDeps(stored);
    await runAccountCodeRequest(deps, caller, { ...request, purpose: "reset" });
    const call = rpc.mock.calls.find(([name]) => name === ServiceRpc.CustomerLoginRequest);
    expect(call?.[1]).toMatchObject({
      p_purpose: "reset",
      p_code_hash: "\\xana@example.pt|reset|654321",
    });
  });

  it("stores only the code hash in the request RPC", async () => {
    const { deps, rpc } = makeDeps(stored);
    await runAccountCodeRequest(deps, caller, request);
    const call = rpc.mock.calls.find(([name]) => name === ServiceRpc.CustomerLoginRequest);
    expect(JSON.stringify(call?.[1])).not.toContain("654321|");
    expect(call?.[1]).toMatchObject({ p_email: "ana@example.pt", p_purpose: "login" });
  });

  it("gives the normal answer when rate limited, without sending", async () => {
    const { deps, rpc } = makeDeps(skipped, { allowed: vi.fn(async () => false) });
    const outcome = await runAccountCodeRequest(deps, caller, request);
    expect(outcome).toEqual({ ok: true, message: accountCodeRequestMessage(10) });
    expect(
      rpc.mock.calls.every(([, args]) => (args as { p_code_hash: unknown }).p_code_hash === null),
    ).toBe(true);
    expect(rpc.mock.calls.some(([name]) => name === ServiceRpc.JobsEnqueue)).toBe(false);
  });

  it("gives the normal answer and logs when the secret is missing, the RPC throws or the enqueue throws", async () => {
    const noSecret = makeDeps(skipped, { codeHash: async () => null });
    expect((await runAccountCodeRequest(noSecret.deps, caller, request)).ok).toBe(true);
    expect(noSecret.deps.fail).toHaveBeenCalledOnce();

    const boom = makeDeps(skipped);
    boom.rpc.mockRejectedValue(new Error("db"));
    expect((await runAccountCodeRequest(boom.deps, caller, request)).ok).toBe(true);

    const enqueueFails = makeDeps(stored);
    enqueueFails.rpc.mockImplementation(async (name: string) => {
      if (name === ServiceRpc.JobsEnqueue) throw new Error("queue");
      return stored;
    });
    expect((await runAccountCodeRequest(enqueueFails.deps, caller, request)).ok).toBe(true);
    expect(enqueueFails.deps.fail).toHaveBeenCalledOnce();
    expect(JSON.stringify(vi.mocked(enqueueFails.deps.fail).mock.calls)).not.toContain("654321");
  });

  it("sends the caller ip hash and trips the global request cap with a distinct log line", async () => {
    const { deps, rpc } = makeDeps(stored);
    await runAccountCodeRequest(deps, caller, request);
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_ip_hash: caller.ipBytea });

    const capped = makeDeps(skipped, { allowed: vi.fn(async (key) => key !== "acct-req:all") });
    expect(await runAccountCodeRequest(capped.deps, caller, request)).toEqual({
      ok: true,
      message: accountCodeRequestMessage(10),
    });
    expect(capped.deps.fail).toHaveBeenCalledWith(AccountFailure.RequestGlobalCap);
    expect(JSON.stringify(vi.mocked(capped.deps.fail).mock.calls)).not.toContain("ana@");
    expect(capped.rpc.mock.calls.some(([name]) => name === ServiceRpc.JobsEnqueue)).toBe(false);
  });

  it("does not let one hammering IP exhaust the global request counter", async () => {
    const counts = new Map<string, number>();
    const allowed = vi.fn(async (key: string, limit: number) => {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next <= limit;
    });
    const { deps } = makeDeps(stored, { allowed });
    for (let index = 0; index < REQUEST_GLOBAL_PER_HOUR; index += 1) {
      await runAccountCodeRequest(deps, caller, { ...request, email: `u${index}@example.pt` });
    }
    expect(counts.get(GLOBAL_REQUEST_KEY)).toBeLessThanOrEqual(10);
    expect(deps.fail).not.toHaveBeenCalledWith(AccountFailure.RequestGlobalCap);

    const other = { ...caller, ipHash: "cd".repeat(32) };
    const outcome = await runAccountCodeRequest(deps, other, request);
    expect(outcome.ok).toBe(true);
    expect(deps.fail).not.toHaveBeenCalledWith(AccountFailure.RequestGlobalCap);
  });

  it("applies the per-block limit before the global counter", async () => {
    const block = { ...caller, ipBlockHash: "blk-1" };
    const allowed = vi.fn(async (key: string) => !key.includes(":blk:"));
    const { deps } = makeDeps(skipped, { allowed });
    await runAccountCodeRequest(deps, block, request);
    expect(allowed.mock.calls.some(([key]) => key === GLOBAL_REQUEST_KEY)).toBe(false);
  });

  it("logs a missing or short secret and still answers normally", async () => {
    const { deps, rpc } = makeDeps(skipped, { secretProblem: () => "account_code_secret_missing" });
    expect((await runAccountCodeRequest(deps, caller, request)).ok).toBe(true);
    expect(deps.fail).toHaveBeenCalledWith(AccountFailure.SecretMissing);
    expect(
      rpc.mock.calls.every(([, args]) => (args as { p_code_hash: unknown }).p_code_hash === null),
    ).toBe(true);
  });

  it("waits out the minimum duration", async () => {
    const { deps } = makeDeps(stored);
    await runAccountCodeRequest(deps, caller, request);
    expect(deps.sleep).toHaveBeenCalledWith(ACCOUNT_MIN_MS);
  });
});

describe("runAccountCodeVerify", () => {
  it("returns the session token and expiry on success", async () => {
    const { deps, rpc } = makeDeps({
      status: "ok",
      sessionExpiresAt: "2027-02-01T00:00:00Z",
      newAccount: true,
    });
    const outcome = await runAccountCodeVerify(deps, caller, verify);
    expect(outcome).toEqual({
      ok: true,
      next: "orders",
      token: "T".repeat(43),
      expiresAt: "2027-02-01T00:00:00Z",
    });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerLoginVerify, {
      p_email: "ana@example.pt",
      p_purpose: "login",
      p_code_hash: "\\xana@example.pt|login|123456",
      p_token_hash: `\\xhash-${"T".repeat(43)}`,
      p_ua_label: "Chrome on Windows",
      p_country: "PT",
      p_ip_hash: caller.ipBytea,
      p_prev_token_hash: null,
    });
  });

  it("sends the reset purpose to SQL and routes the user to set a password", async () => {
    const { deps, rpc } = makeDeps({
      status: "ok",
      sessionExpiresAt: "2027-02-01T00:00:00Z",
      newAccount: false,
    });
    const outcome = await runAccountCodeVerify(deps, caller, { ...verify, purpose: "reset" });
    expect(outcome).toMatchObject({ ok: true, next: "set_password" });
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({
      p_purpose: "reset",
      p_code_hash: "\\xana@example.pt|reset|123456",
    });
  });

  it("passes the hash of the session already in the cookie so login revokes it", async () => {
    const { deps, rpc } = makeDeps({
      status: "ok",
      sessionExpiresAt: "2027-02-01T00:00:00Z",
      newAccount: false,
    });
    await runAccountCodeVerify(deps, caller, verify, "OLD");
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({ p_prev_token_hash: "\\xhash-OLD" });
  });

  it("logs a guarded verify and a tripped global failure cap without revealing it", async () => {
    const allowed = vi.fn(async (key: string) => key !== "acct-vfail:all");
    const { deps } = makeDeps({ status: "invalid", capped: true }, { allowed });
    expect(await runAccountCodeVerify(deps, caller, verify)).toEqual({
      ok: false,
      message: ACCOUNT_INVALID_MESSAGE,
    });
    const reasons = vi.mocked(deps.fail).mock.calls.map(([reason]) => reason);
    expect(reasons).toEqual([AccountFailure.VerifyGuarded, AccountFailure.VerifyGlobalCap]);
  });

  it("fails loudly and generically when the secret is missing or short", async () => {
    const { deps, rpc } = makeDeps(
      { status: "ok" },
      { secretProblem: () => "account_code_secret_too_short" },
    );
    expect(await runAccountCodeVerify(deps, caller, verify)).toEqual({
      ok: false,
      message: ACCOUNT_INVALID_MESSAGE,
    });
    expect(deps.fail).toHaveBeenCalledWith(AccountFailure.SecretTooShort);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns one generic failure for invalid, malformed, throwing and rate limited", async () => {
    const expected = { ok: false, message: ACCOUNT_INVALID_MESSAGE };
    expect(
      await runAccountCodeVerify(makeDeps({ status: "invalid" }).deps, caller, verify),
    ).toEqual(expected);
    expect(await runAccountCodeVerify(makeDeps({ junk: 1 }).deps, caller, verify)).toEqual(
      expected,
    );
    const boom = makeDeps(null);
    boom.rpc.mockRejectedValue(new Error("db"));
    expect(await runAccountCodeVerify(boom.deps, caller, verify)).toEqual(expected);
    const limited = makeDeps({ status: "ok" }, { allowed: vi.fn(async () => false) });
    expect(await runAccountCodeVerify(limited.deps, caller, verify)).toEqual(expected);
    expect(limited.rpc).not.toHaveBeenCalled();
  });
});

describe("runAccountSession and runAccountSignOut", () => {
  it("reads the session, flags a stale cookie and survives RPC errors", async () => {
    const ok = {
      status: "ok",
      email: "ana@example.pt",
      locale: null,
      version: 1,
      credentials: ["email_code"],
      stepUpActive: false,
      expiresAt: "2027-02-01T00:00:00Z",
    };
    expect(await runAccountSession(makeDeps(ok).deps, "tok")).toEqual({
      view: {
        signedIn: true,
        email: "ana@example.pt",
        locale: null,
        version: 1,
        name: null,
        firstName: null,
        lastName: null,
        phone: null,
        phoneCountry: null,
        credentials: ["email_code"],
        stepUpActive: false,
      },
      stale: false,
    });
    expect(await runAccountSession(makeDeps({ status: "rotated" }).deps, "tok")).toEqual({
      view: { signedIn: false },
      stale: false,
    });
    expect(await runAccountSession(makeDeps({ status: "none" }).deps, "tok")).toEqual({
      view: { signedIn: false },
      stale: true,
    });
    expect(await runAccountSession(makeDeps(ok).deps, null)).toEqual({
      view: { signedIn: false },
      stale: false,
    });
    const boom = makeDeps(null);
    boom.rpc.mockRejectedValue(new Error("db"));
    expect((await runAccountSession(boom.deps, "tok")).stale).toBe(false);
  });

  it("reports a failed revoke instead of claiming a confirmed sign-out", async () => {
    const { deps, rpc } = makeDeps(true);
    rpc.mockRejectedValue(new Error("db"));
    expect(await runAccountSignOut(deps, "tok")).toEqual({ ok: false });
    expect(deps.fail).toHaveBeenCalledWith(AccountFailure.SignOutFailed);
  });

  it("signs out idempotently", async () => {
    const { deps, rpc } = makeDeps(true);
    expect(await runAccountSignOut(deps, null)).toEqual({ ok: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(await runAccountSignOut(deps, "tok")).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerSessionRevoke, {
      p_token_hash: "\\xhash-tok",
    });
  });
});
