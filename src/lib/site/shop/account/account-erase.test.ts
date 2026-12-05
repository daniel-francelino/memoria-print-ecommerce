import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { AccountFailure, type AccountCaller } from "@/lib/site/shop/account/account";
import {
  ERASE_DAY,
  eraseAccountSchema,
  erasureHmacHex,
  runEraseAccount,
  type EraseDeps,
} from "@/lib/site/shop/account/account-erase";
import {
  ACCOUNT_GENERIC_MESSAGE,
  ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
  AccountActionReason,
} from "@/lib/site/shop/account/account-types";

const caller: AccountCaller = {
  ipHash: "ab".repeat(32),
  ipBlockHash: null,
  ipBytea: `\\x${"ab".repeat(32)}`,
  uaLabel: null,
  country: "PT",
};
const TOKEN = "S".repeat(43);
const EMAIL = "ana.silva@example.pt";
const sessionOk = {
  status: "ok",
  email: EMAIL,
  locale: "pt-PT",
  version: 1,
  credentials: ["email_code"],
  stepUpActive: true,
  expiresAt: "2027-02-01T00:00:00Z",
};

const makeDeps = (answers: Record<string, unknown>, overrides: Partial<EraseDeps> = {}) => {
  const rpc = vi.fn(async (name: string, _args: Record<string, unknown>): Promise<unknown> => {
    const answer = answers[name];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const deps: EraseDeps = {
    secretProblem: () => null,
    rpc,
    allowed: vi.fn(async () => true),
    hmac: async (value) => `h:${value}`,
    codeHash: async () => null,
    newCode: () => "654321",
    newToken: () => "N",
    tokenHash: async (token) => `\\xhash-${token}`,
    sleep: vi.fn(async () => undefined),
    now: () => 0,
    fail: vi.fn(),
    erasureHmac: async () => `\\x${"ee".repeat(32)}`,
    ...overrides,
  };
  return { deps, rpc };
};

const input = { confirm: true } as const;

describe("eraseAccountSchema", () => {
  it("requires the literal confirmation", () => {
    expect(eraseAccountSchema.safeParse({ confirm: true }).success).toBe(true);
    expect(eraseAccountSchema.safeParse({ confirm: false }).success).toBe(false);
    expect(eraseAccountSchema.safeParse({}).success).toBe(false);
  });
});

describe("erasureHmacHex", () => {
  it("is a keyed 32-byte hex digest that never contains the e-mail and ignores case and spaces", async () => {
    const secret = "k".repeat(32);
    const a = await erasureHmacHex(secret, " Ana.Silva@Example.PT ");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(await erasureHmacHex(secret, EMAIL));
    expect(a).not.toBe(await erasureHmacHex("j".repeat(32), EMAIL));
    expect(a).not.toContain("ana");
  });
});

describe("runEraseAccount", () => {
  it("erases with the token hash and the HMAC only, and the e-mail only to be checked in SQL", async () => {
    const { deps, rpc } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerAccountErase]: { status: "ok" },
    });
    const outcome = await runEraseAccount(deps, caller, TOKEN, input);
    expect(outcome).toEqual({ ok: true, cleared: true });
    const call = rpc.mock.calls.find(([name]) => name === ServiceRpc.CustomerAccountErase);
    expect(call?.[1]).toEqual({
      p_token_hash: `\\xhash-${TOKEN}`,
      p_email: "ana.silva@example.pt",
      p_email_hmac: `\\x${"ee".repeat(32)}`,
    });
    expect(JSON.stringify(call?.[1]).replace("ana.silva@example.pt", "")).not.toContain("@");
  });

  it("refuses without a session and does not call SQL", async () => {
    const { deps, rpc } = makeDeps({});
    expect(await runEraseAccount(deps, caller, null, input)).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("tells the caller to clear a stale cookie and never calls erase", async () => {
    const { deps, rpc } = makeDeps({ [ServiceRpc.CustomerSessionGet]: { status: "none" } });
    const outcome = await runEraseAccount(deps, caller, TOKEN, input);
    expect(outcome).toMatchObject({ ok: false, cleared: true });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("asks for step-up when SQL says so and keeps the cookie", async () => {
    const { deps } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: { ...sessionOk, stepUpActive: false },
      [ServiceRpc.CustomerAccountErase]: { status: "step_up_required" },
    });
    expect(await runEraseAccount(deps, caller, TOKEN, input)).toEqual({
      ok: false,
      reason: AccountActionReason.StepUpRequired,
      message: ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
    });
  });

  it("is idempotent: a repeated call (session already gone) is a generic refusal that clears the cookie", async () => {
    const { deps } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerAccountErase]: { status: "invalid" },
    });
    expect(await runEraseAccount(deps, caller, TOKEN, input)).toEqual({
      ok: false,
      reason: AccountActionReason.Generic,
      message: ACCOUNT_GENERIC_MESSAGE,
      cleared: true,
    });
  });

  it("fails closed on rate limit, missing secret and SQL errors, without erasing", async () => {
    const limited = makeDeps(
      { [ServiceRpc.CustomerSessionGet]: sessionOk },
      { allowed: vi.fn(async () => false) },
    );
    expect(await runEraseAccount(limited.deps, caller, TOKEN, input)).toMatchObject({ ok: false });
    expect(limited.rpc).not.toHaveBeenCalledWith(
      ServiceRpc.CustomerAccountErase,
      expect.anything(),
    );

    const noSecret = makeDeps(
      { [ServiceRpc.CustomerSessionGet]: sessionOk },
      { erasureHmac: async () => null },
    );
    expect(await runEraseAccount(noSecret.deps, caller, TOKEN, input)).toMatchObject({ ok: false });
    expect(noSecret.deps.fail).toHaveBeenCalledWith(AccountFailure.SecretMissing);
    expect(noSecret.rpc).toHaveBeenCalledTimes(1);

    const broken = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerAccountErase]: new Error("boom"),
    });
    expect(await runEraseAccount(broken.deps, caller, TOKEN, input)).toMatchObject({ ok: false });
    expect(broken.deps.fail).toHaveBeenCalled();
  });

  it("applies the per-account daily cap", async () => {
    const allowed = vi.fn(async (_key: string, _limit: number, _window: string) => true);
    const { deps } = makeDeps(
      {
        [ServiceRpc.CustomerSessionGet]: sessionOk,
        [ServiceRpc.CustomerAccountErase]: { status: "ok" },
      },
      { allowed },
    );
    await runEraseAccount(deps, caller, TOKEN, input);
    expect(
      allowed.mock.calls.some(([, limit, window]) => limit === 3 && window === ERASE_DAY),
    ).toBe(true);
  });
});
