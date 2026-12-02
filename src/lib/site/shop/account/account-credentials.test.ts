import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { AccountFailure, type AccountCaller } from "@/lib/site/shop/account/account";
import {
  PASSWORD_MIN_MS,
  pepperProblemOf,
  runPasswordSignIn,
  runRemoveCredential,
  runRequestStepUp,
  runSetPassword,
  runVerifyStepUp,
  type CredentialDeps,
} from "@/lib/site/shop/account/account-credentials";
import { PasswordFailure } from "@/lib/site/shop/account/account-password";
import {
  ACCOUNT_GENERIC_MESSAGE,
  ACCOUNT_PASSWORD_INVALID_MESSAGE,
  ACCOUNT_STEP_UP_INVALID_MESSAGE,
  ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
  ACCOUNT_STEP_UP_SENT_MESSAGE,
} from "@/lib/site/shop/account/account-types";

const caller: AccountCaller = {
  ipHash: "ab".repeat(32),
  ipBlockHash: "cd".repeat(32),
  ipBytea: `\\x${"ab".repeat(32)}`,
  uaLabel: "Chrome on Windows",
  country: "PT",
};
const PLAIN = "cavalo bateria agrafo lua";
const PRE = "PRE-HASH-OF-PASSWORD";
const TOKEN = "S".repeat(43);
const NEW_TOKEN = "T".repeat(43);
const EXPIRES = "2027-02-01T00:00:00Z";
const CODE_ID = "11111111-1111-4111-8111-111111111111";
const sessionOk = {
  status: "ok",
  email: "ana.silva@example.pt",
  locale: "pt-PT",
  version: 1,
  credentials: ["email_code"],
  stepUpActive: true,
  expiresAt: EXPIRES,
};
const signedOk = { status: "ok", sessionExpiresAt: EXPIRES };

const makeDeps = (
  answers: Partial<Record<string, unknown>>,
  overrides: Partial<CredentialDeps> = {},
) => {
  const rpc = vi.fn(async (name: string, _args: Record<string, unknown>): Promise<unknown> => {
    if (name in answers) return answers[name];
    return undefined;
  });
  const deps: CredentialDeps = {
    secretProblem: () => null,
    pepperProblem: () => null,
    preHash: vi.fn(async () => PRE),
    rpc,
    allowed: vi.fn(async () => true),
    hmac: async (value) => `h:${value}`,
    codeHash: async (email, purpose, code) => `\\x${email}|${purpose}|${code}`,
    newCode: () => "654321",
    newToken: vi.fn(() => NEW_TOKEN),
    tokenHash: async (token) => `\\xhash-${token}`,
    sleep: vi.fn(async () => undefined),
    now: () => 0,
    fail: vi.fn(),
    ...overrides,
  };
  return { deps, rpc };
};

const serialised = (value: unknown) => JSON.stringify(value);

describe("pepperProblemOf", () => {
  it("fails loudly when missing or shorter than 32 characters", () => {
    expect(pepperProblemOf(undefined)).toBe(PasswordFailure.PepperMissing);
    expect(pepperProblemOf("")).toBe(PasswordFailure.PepperMissing);
    expect(pepperProblemOf("short")).toBe(PasswordFailure.PepperTooShort);
    expect(pepperProblemOf("p".repeat(32))).toBeNull();
  });
});

describe("runPasswordSignIn", () => {
  const input = { email: " Ana.Silva@Example.PT ", password: PLAIN };

  it("returns the new token and sends only the pre-hash to SQL", async () => {
    const { deps, rpc } = makeDeps({ [ServiceRpc.CustomerPasswordSignIn]: signedOk });
    const outcome = await runPasswordSignIn(deps, caller, input, "OLD");
    expect(outcome).toEqual({ ok: true, token: NEW_TOKEN, expiresAt: EXPIRES });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerPasswordSignIn, {
      p_email: "ana.silva@example.pt",
      p_pre: PRE,
      p_token_hash: `\\xhash-${NEW_TOKEN}`,
      p_ua_label: "Chrome on Windows",
      p_country: "PT",
      p_prev_token_hash: "\\xhash-OLD",
    });
    expect(serialised(rpc.mock.calls)).not.toContain(PLAIN);
  });

  it("gives one identical failure for wrong, malformed, throwing, rate limited and missing pepper", async () => {
    const expected = { ok: false, message: ACCOUNT_PASSWORD_INVALID_MESSAGE };
    expect(
      await runPasswordSignIn(
        makeDeps({ [ServiceRpc.CustomerPasswordSignIn]: { status: "invalid" } }).deps,
        caller,
        input,
      ),
    ).toEqual(expected);
    expect(
      await runPasswordSignIn(
        makeDeps({ [ServiceRpc.CustomerPasswordSignIn]: { junk: 1 } }).deps,
        caller,
        input,
      ),
    ).toEqual(expected);
    const boom = makeDeps({});
    boom.rpc.mockRejectedValue(new Error("db"));
    expect(await runPasswordSignIn(boom.deps, caller, input)).toEqual(expected);
    expect(boom.deps.fail).toHaveBeenCalledWith(PasswordFailure.SignInFailed);
    const limited = makeDeps({}, { allowed: vi.fn(async () => false) });
    expect(await runPasswordSignIn(limited.deps, caller, input)).toEqual(expected);
    const noPepper = makeDeps({}, { pepperProblem: () => PasswordFailure.PepperMissing });
    expect(await runPasswordSignIn(noPepper.deps, caller, input)).toEqual(expected);
    expect(noPepper.deps.fail).toHaveBeenCalledWith(PasswordFailure.PepperMissing);
  });

  it("applies the rate limits before any hash or RPC", async () => {
    const { deps, rpc } = makeDeps({}, { allowed: vi.fn(async () => false) });
    await runPasswordSignIn(deps, caller, input);
    expect(deps.preHash).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    expect(deps.allowed).toHaveBeenCalledWith(`acct-pw:ip:${caller.ipHash}`, 20, "1 hour");
  });

  it("keeps the same minimum duration for every outcome", async () => {
    const ok = makeDeps({ [ServiceRpc.CustomerPasswordSignIn]: signedOk });
    const bad = makeDeps({ [ServiceRpc.CustomerPasswordSignIn]: { status: "invalid" } });
    await runPasswordSignIn(ok.deps, caller, input);
    await runPasswordSignIn(bad.deps, caller, input);
    expect(ok.deps.sleep).toHaveBeenCalledWith(PASSWORD_MIN_MS);
    expect(bad.deps.sleep).toHaveBeenCalledWith(PASSWORD_MIN_MS);
  });

  it("never logs the password, the pre-hash or the e-mail", async () => {
    const boom = makeDeps({}, { pepperProblem: () => PasswordFailure.PepperTooShort });
    boom.rpc.mockRejectedValue(new Error(PLAIN));
    await runPasswordSignIn(boom.deps, caller, input);
    const noPepper = makeDeps({}, {});
    noPepper.rpc.mockRejectedValue(new Error(PLAIN));
    await runPasswordSignIn(noPepper.deps, caller, input);
    const logged = serialised([
      vi.mocked(boom.deps.fail).mock.calls,
      vi.mocked(noPepper.deps.fail).mock.calls,
    ]);
    for (const secret of [PLAIN, PRE, "ana.silva", "example.pt"]) {
      expect(logged).not.toContain(secret);
    }
  });
});

describe("password hash budget", () => {
  const input = { email: "ana.silva@example.pt", password: PLAIN };
  const denyKey = (key: string) => vi.fn(async (candidate: string) => !candidate.startsWith(key));

  it("fails closed before any hash on the global budget for sign-in, set and step-up by password", async () => {
    const run = async (call: (deps: CredentialDeps) => Promise<unknown>) => {
      const { deps, rpc } = makeDeps(
        { [ServiceRpc.CustomerSessionGet]: sessionOk },
        { allowed: denyKey("acct-pw:all") },
      );
      await call(deps);
      expect(deps.preHash).not.toHaveBeenCalled();
      expect(rpc.mock.calls.some(([name]) => name.startsWith("customer_password"))).toBe(false);
      expect(
        rpc.mock.calls.some(([name]) => name === ServiceRpc.CustomerStepUpVerifyPassword),
      ).toBe(false);
      expect(deps.fail).toHaveBeenCalledWith(PasswordFailure.GlobalBudget);
      const logged = serialised((deps.fail as ReturnType<typeof vi.fn>).mock.calls);
      expect(logged).not.toContain("ana.silva");
      expect(logged).not.toContain(PLAIN);
    };
    await run((deps) => runPasswordSignIn(deps, caller, input));
    await run((deps) => runSetPassword(deps, caller, TOKEN, { newPassword: PLAIN }));
    await run((deps) => runVerifyStepUp(deps, caller, TOKEN, { password: PLAIN }));
  });

  it("answers sign-in with the usual failure when the budget is spent", async () => {
    const { deps } = makeDeps({}, { allowed: denyKey("acct-pw:all") });
    expect(await runPasswordSignIn(deps, caller, input)).toEqual({
      ok: false,
      message: ACCOUNT_PASSWORD_INVALID_MESSAGE,
    });
  });

  it("applies the IPv6 block bucket next to the per-IP bucket and skips it for IPv4", async () => {
    const blocked = makeDeps({}, { allowed: denyKey("acct-pw:b48:") });
    await runPasswordSignIn(blocked.deps, caller, input);
    expect(blocked.deps.allowed).toHaveBeenCalledWith(
      `acct-pw:b48:${caller.ipBlockHash}`,
      100,
      "1 hour",
    );
    expect(blocked.deps.preHash).not.toHaveBeenCalled();
    expect(blocked.deps.fail).toHaveBeenCalledWith(PasswordFailure.BlockBudget);
    const v4 = makeDeps({ [ServiceRpc.CustomerPasswordSignIn]: signedOk });
    await runPasswordSignIn(v4.deps, { ...caller, ipBlockHash: null }, input);
    const keys = (v4.deps.allowed as ReturnType<typeof vi.fn>).mock.calls.map(([key]) => key);
    expect(keys.some((key: string) => key.startsWith("acct-pw:b48:"))).toBe(false);
    expect(keys).toContain("acct-pw:all");
  });
});

describe("runSetPassword", () => {
  const input = { newPassword: PLAIN };

  it("rotates the token and sends the pre-hash with the new token hash", async () => {
    const { deps, rpc } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerPasswordSet]: signedOk,
    });
    expect(await runSetPassword(deps, caller, TOKEN, input)).toEqual({
      ok: true,
      token: NEW_TOKEN,
      expiresAt: EXPIRES,
    });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerPasswordSet, {
      p_token_hash: `\\xhash-${TOKEN}`,
      p_pre: PRE,
      p_new_token_hash: `\\xhash-${NEW_TOKEN}`,
    });
    expect(serialised(rpc.mock.calls)).not.toContain(PLAIN);
    expect(deps.sleep).toHaveBeenCalledWith(PASSWORD_MIN_MS);
  });

  it("enforces the policy on the server before hashing or calling SQL", async () => {
    const { deps, rpc } = makeDeps({ [ServiceRpc.CustomerSessionGet]: sessionOk });
    const weak = await runSetPassword(deps, caller, TOKEN, { newPassword: "1234567890" });
    expect(weak).toMatchObject({ ok: false, reason: "policy" });
    const emailPart = await runSetPassword(deps, caller, TOKEN, {
      newPassword: "x-ana.silva-9981",
    });
    expect(emailPart).toMatchObject({ ok: false, reason: "policy" });
    expect(deps.preHash).not.toHaveBeenCalled();
    expect(rpc.mock.calls.some(([name]) => name === ServiceRpc.CustomerPasswordSet)).toBe(false);
  });

  it("reports a missing step-up and nothing else about the account", async () => {
    const { deps } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerPasswordSet]: { status: "step_up_required" },
    });
    expect(await runSetPassword(deps, caller, TOKEN, input)).toEqual({
      ok: false,
      reason: "step_up_required",
      message: ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
    });
  });

  it("fails generically without a session, when rate limited, throwing or without pepper", async () => {
    const generic = { ok: false, reason: "generic", message: ACCOUNT_GENERIC_MESSAGE };
    expect(await runSetPassword(makeDeps({}).deps, caller, null, input)).toEqual(generic);
    expect(
      await runSetPassword(
        makeDeps({ [ServiceRpc.CustomerSessionGet]: { status: "none" } }).deps,
        caller,
        TOKEN,
        input,
      ),
    ).toEqual(generic);
    const limited = makeDeps({}, { allowed: vi.fn(async () => false) });
    expect(await runSetPassword(limited.deps, caller, TOKEN, input)).toEqual(generic);
    expect(limited.rpc).not.toHaveBeenCalled();
    const boom = makeDeps({ [ServiceRpc.CustomerSessionGet]: sessionOk });
    boom.rpc.mockImplementation(async (name: string) => {
      if (name === ServiceRpc.CustomerSessionGet) return sessionOk;
      throw new Error("db");
    });
    expect(await runSetPassword(boom.deps, caller, TOKEN, input)).toEqual(generic);
    expect(boom.deps.fail).toHaveBeenCalledWith(PasswordFailure.SetFailed);
    const noPepper = makeDeps(
      { [ServiceRpc.CustomerSessionGet]: sessionOk },
      { pepperProblem: () => PasswordFailure.PepperMissing },
    );
    expect(await runSetPassword(noPepper.deps, caller, TOKEN, input)).toEqual(generic);
  });
});

describe("runRemoveCredential", () => {
  it("rotates the token on success and maps a missing step-up", async () => {
    const ok = makeDeps({ [ServiceRpc.CustomerCredentialRemove]: signedOk });
    expect(await runRemoveCredential(ok.deps, caller, TOKEN, { kind: "password" })).toEqual({
      ok: true,
      token: NEW_TOKEN,
      expiresAt: EXPIRES,
    });
    expect(ok.rpc).toHaveBeenCalledWith(ServiceRpc.CustomerCredentialRemove, {
      p_token_hash: `\\xhash-${TOKEN}`,
      p_kind: "password",
      p_new_token_hash: `\\xhash-${NEW_TOKEN}`,
    });
    const stale = makeDeps({
      [ServiceRpc.CustomerCredentialRemove]: { status: "step_up_required" },
    });
    expect(
      await runRemoveCredential(stale.deps, caller, TOKEN, { kind: "password" }),
    ).toMatchObject({
      ok: false,
      reason: "step_up_required",
    });
    const invalid = makeDeps({ [ServiceRpc.CustomerCredentialRemove]: { status: "invalid" } });
    expect(
      await runRemoveCredential(invalid.deps, caller, TOKEN, { kind: "password" }),
    ).toMatchObject({
      ok: false,
      reason: "generic",
    });
  });

  it("fails generically without a session, when rate limited, malformed or throwing", async () => {
    const generic = { ok: false, reason: "generic", message: ACCOUNT_GENERIC_MESSAGE };
    const input = { kind: "password" as const };
    const none = makeDeps({});
    expect(await runRemoveCredential(none.deps, caller, null, input)).toEqual(generic);
    expect(none.rpc).not.toHaveBeenCalled();
    const limited = makeDeps({}, { allowed: vi.fn(async () => false) });
    expect(await runRemoveCredential(limited.deps, caller, TOKEN, input)).toEqual(generic);
    expect(limited.rpc).not.toHaveBeenCalled();
    const malformed = makeDeps({ [ServiceRpc.CustomerCredentialRemove]: { junk: 1 } });
    expect(await runRemoveCredential(malformed.deps, caller, TOKEN, input)).toEqual(generic);
    const boom = makeDeps({});
    boom.rpc.mockRejectedValue(new Error("db"));
    expect(await runRemoveCredential(boom.deps, caller, TOKEN, input)).toEqual(generic);
    expect(boom.deps.fail).toHaveBeenCalledWith(PasswordFailure.RemoveFailed);
    expect(serialised((boom.deps.fail as ReturnType<typeof vi.fn>).mock.calls)).not.toContain(
      TOKEN,
    );
  });
});

describe("runRequestStepUp", () => {
  const stored = {
    status: "stored",
    ttlMinutes: 10,
    codeId: CODE_ID,
    expiresAt: "2027-01-01T12:10:00Z",
    locale: "pt",
  };

  it("answers the same when stored, skipped or rate limited and enqueues only when stored", async () => {
    const a = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerStepUpRequest]: stored,
    });
    const b = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerStepUpRequest]: { status: "skipped", ttlMinutes: 10 },
    });
    const c = makeDeps({}, { allowed: vi.fn(async () => false) });
    const expected = { ok: true, message: ACCOUNT_STEP_UP_SENT_MESSAGE };
    expect(await runRequestStepUp(a.deps, caller, TOKEN)).toEqual(expected);
    expect(await runRequestStepUp(b.deps, caller, TOKEN)).toEqual(expected);
    expect(await runRequestStepUp(c.deps, caller, TOKEN)).toEqual(expected);
    const enqueue = a.rpc.mock.calls.find(([name]) => name === ServiceRpc.JobsEnqueue);
    expect(enqueue?.[1]).toMatchObject({
      p_dedupe_key: `email.send:account_code:${CODE_ID}`,
      p_payload: { template: "account_code", to: "ana.silva@example.pt", code: "654321" },
    });
    expect(b.rpc.mock.calls.some(([name]) => name === ServiceRpc.JobsEnqueue)).toBe(false);
    expect(c.rpc).not.toHaveBeenCalled();
    const call = a.rpc.mock.calls.find(([name]) => name === ServiceRpc.CustomerStepUpRequest);
    expect(call?.[1]).toEqual({
      p_token_hash: `\\xhash-${TOKEN}`,
      p_code_hash: "\\xana.silva@example.pt|step_up|654321",
      p_locale: "pt-PT",
      p_ip_hash: caller.ipBytea,
    });
  });

  it("uses its own global bucket, separate from the anonymous request budget", async () => {
    const { deps, rpc } = makeDeps(
      {},
      { allowed: vi.fn(async (key: string) => key !== "acct-sreq:all") },
    );
    expect(await runRequestStepUp(deps, caller, TOKEN)).toEqual({
      ok: true,
      message: ACCOUNT_STEP_UP_SENT_MESSAGE,
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(deps.allowed).toHaveBeenCalledWith("acct-sreq:all", 300, "1 hour");
    expect(deps.allowed).not.toHaveBeenCalledWith(
      "acct-req:all",
      expect.anything(),
      expect.anything(),
    );
    expect(deps.fail).toHaveBeenCalledWith(PasswordFailure.StepUpRequestGlobalCap);
    const anonymousSpent = makeDeps(
      {
        [ServiceRpc.CustomerSessionGet]: sessionOk,
        [ServiceRpc.CustomerStepUpRequest]: stored,
      },
      { allowed: vi.fn(async (key: string) => key !== "acct-req:all") },
    );
    await runRequestStepUp(anonymousSpent.deps, caller, TOKEN);
    expect(anonymousSpent.rpc.mock.calls.some(([name]) => name === ServiceRpc.JobsEnqueue)).toBe(
      true,
    );
  });

  it("fails without a session and logs a missing secret", async () => {
    expect((await runRequestStepUp(makeDeps({}).deps, caller, null)).ok).toBe(false);
    const { deps } = makeDeps({}, { secretProblem: () => AccountFailure.SecretMissing });
    expect((await runRequestStepUp(deps, caller, TOKEN)).ok).toBe(true);
    expect(deps.fail).toHaveBeenCalledWith(AccountFailure.SecretMissing);
  });
});

describe("runVerifyStepUp", () => {
  const failure = { ok: false, reason: "generic", message: ACCOUNT_STEP_UP_INVALID_MESSAGE };

  it("verifies by code against the session e-mail and step_up purpose", async () => {
    const { deps, rpc } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerStepUpVerifyCode]: { status: "ok" },
    });
    expect(await runVerifyStepUp(deps, caller, TOKEN, { code: "123456" })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerStepUpVerifyCode, {
      p_token_hash: `\\xhash-${TOKEN}`,
      p_code_hash: "\\xana.silva@example.pt|step_up|123456",
      p_ip_hash: caller.ipBytea,
    });
  });

  it("verifies by password with the pre-hash only", async () => {
    const { deps, rpc } = makeDeps({ [ServiceRpc.CustomerStepUpVerifyPassword]: { status: "ok" } });
    expect(await runVerifyStepUp(deps, caller, TOKEN, { password: PLAIN })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerStepUpVerifyPassword, {
      p_token_hash: `\\xhash-${TOKEN}`,
      p_pre: PRE,
    });
    expect(serialised(rpc.mock.calls)).not.toContain(PLAIN);
    expect(deps.sleep).toHaveBeenCalledWith(PASSWORD_MIN_MS);
  });

  it("gives one failure for invalid, capped, throwing, limited and signed-out and logs guarded mode", async () => {
    const invalid = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerStepUpVerifyCode]: { status: "invalid", capped: true },
    });
    expect(await runVerifyStepUp(invalid.deps, caller, TOKEN, { code: "123456" })).toEqual(failure);
    expect(invalid.deps.fail).toHaveBeenCalledWith(AccountFailure.VerifyGuarded);
    const wrongPassword = makeDeps({
      [ServiceRpc.CustomerStepUpVerifyPassword]: { status: "invalid" },
    });
    expect(await runVerifyStepUp(wrongPassword.deps, caller, TOKEN, { password: PLAIN })).toEqual(
      failure,
    );
    const boom = makeDeps({});
    boom.rpc.mockRejectedValue(new Error("db"));
    expect(await runVerifyStepUp(boom.deps, caller, TOKEN, { password: PLAIN })).toEqual(failure);
    const limited = makeDeps({}, { allowed: vi.fn(async () => false) });
    expect(await runVerifyStepUp(limited.deps, caller, TOKEN, { code: "123456" })).toEqual(failure);
    expect(limited.rpc).not.toHaveBeenCalled();
    expect(await runVerifyStepUp(makeDeps({}).deps, caller, null, { code: "123456" })).toEqual(
      failure,
    );
  });
});
