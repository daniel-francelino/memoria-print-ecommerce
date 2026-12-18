import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { AccountDeps } from "@/lib/site/shop/account/account";
import {
  runConfirmEmailChange,
  runRequestEmailChange,
} from "@/lib/site/shop/account/account-email-change";
import {
  runListAccountSessions,
  runListSecurityEvents,
  runRevokeAccountSession,
  runRevokeOtherSessions,
} from "@/lib/site/shop/account/account-sessions";
import {
  AccountActionReason,
  ACCOUNT_CODE_DEFAULT_TTL_MINUTES,
  accountCodeRequestMessage,
} from "@/lib/site/shop/account/account-types";

const caller = {
  ipHash: "ab".repeat(32),
  ipBlockHash: null,
  ipBytea: `\\x${"ab".repeat(32)}`,
  uaLabel: "Chrome on Windows",
  country: "PT",
};
const TOKEN = "S".repeat(43);
const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const CODE_ID = "11111111-1111-4111-8111-111111111111";
const stored = {
  status: "stored",
  ttlMinutes: 10,
  codeId: CODE_ID,
  expiresAt: "2027-01-01T12:10:00Z",
  locale: "pt",
};
const skipped = { status: "skipped", ttlMinutes: 10 };
const EXPIRES = "2027-02-01T00:00:00Z";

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
    newToken: () => "N".repeat(43),
    tokenHash: async (token) => `\\xhash-${token}`,
    sleep: vi.fn(async () => undefined),
    now: () => 0,
    fail: vi.fn(),
    ...overrides,
  };
  return { deps, rpc };
};

describe("runRequestEmailChange", () => {
  const input = { newEmail: " New@Example.PT " };

  it("answers identically when the target is free or taken and sends the code only when stored", async () => {
    const free = makeDeps(stored);
    const taken = makeDeps(skipped);
    const first = await runRequestEmailChange(free.deps, caller, TOKEN, input);
    const second = await runRequestEmailChange(taken.deps, caller, TOKEN, input);
    expect(first).toEqual(second);
    expect(first).toEqual({
      ok: true,
      message: accountCodeRequestMessage(10),
    });
    expect(free.rpc.mock.calls.map(([name]) => name)).toEqual(
      taken.rpc.mock.calls.map(([name]) => name),
    );
    expect(free.rpc.mock.calls.some(([name]) => name === ServiceRpc.JobsEnqueue)).toBe(false);
    const call = free.rpc.mock.calls.find(
      ([name]) => name === ServiceRpc.CustomerEmailChangeRequest,
    );
    expect(call?.[1]).toMatchObject({ p_code: "654321" });
  });

  it("binds the code hash to the new address and sends the normalised target to the database", async () => {
    const { deps, rpc } = makeDeps(stored);
    await runRequestEmailChange(deps, caller, TOKEN, input);
    const call = rpc.mock.calls.find(([name]) => name === ServiceRpc.CustomerEmailChangeRequest);
    expect(call?.[1]).toMatchObject({
      p_new_email: "new@example.pt",
      p_code_hash: "\\xnew@example.pt|change_email|654321",
      p_token_hash: `\\xhash-${TOKEN}`,
    });
  });

  it("surfaces the step-up requirement from the database", async () => {
    const { deps } = makeDeps({ status: "step_up_required", ttlMinutes: 10 });
    const result = await runRequestEmailChange(deps, caller, TOKEN, input);
    expect(result).toMatchObject({ ok: false, reason: AccountActionReason.StepUpRequired });
  });

  it("fails closed without calling the database when the limiter denies", async () => {
    const { deps, rpc } = makeDeps(stored, { allowed: vi.fn(async () => false) });
    const result = await runRequestEmailChange(deps, caller, TOKEN, input);
    expect(result).toEqual({
      ok: true,
      message: accountCodeRequestMessage(ACCOUNT_CODE_DEFAULT_TTL_MINUTES),
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses without a session and does not call the database", async () => {
    const { deps, rpc } = makeDeps(stored);
    expect(await runRequestEmailChange(deps, caller, null, input)).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps the same answer when the database throws", async () => {
    const { deps } = makeDeps(stored);
    deps.rpc = vi.fn(async () => {
      throw new Error("down");
    });
    expect(await runRequestEmailChange(deps, caller, TOKEN, input)).toEqual({
      ok: true,
      message: accountCodeRequestMessage(ACCOUNT_CODE_DEFAULT_TTL_MINUTES),
    });
    expect(deps.fail).toHaveBeenCalled();
  });

  it("does not send a code when the secret is missing", async () => {
    const { deps, rpc } = makeDeps(stored, { secretProblem: () => "account_code_secret_missing" });
    await runRequestEmailChange(deps, caller, TOKEN, input);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("runConfirmEmailChange", () => {
  const input = { newEmail: "new@example.pt", code: "123456" };

  it("returns a rotated token on success", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", sessionExpiresAt: EXPIRES });
    const result = await runConfirmEmailChange(deps, caller, TOKEN, input);
    expect(result).toEqual({ ok: true, token: "N".repeat(43), expiresAt: EXPIRES });
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({
      p_code_hash: "\\xnew@example.pt|change_email|123456",
      p_new_token_hash: `\\xhash-${"N".repeat(43)}`,
    });
  });

  it("maps step-up, invalid and capped answers without leaking", async () => {
    const stepUp = makeDeps({ status: "step_up_required" });
    expect(await runConfirmEmailChange(stepUp.deps, caller, TOKEN, input)).toMatchObject({
      ok: false,
      reason: AccountActionReason.StepUpRequired,
    });
    const invalid = makeDeps({ status: "invalid" });
    const capped = makeDeps({ status: "invalid", capped: true });
    const a = await runConfirmEmailChange(invalid.deps, caller, TOKEN, input);
    const b = await runConfirmEmailChange(capped.deps, caller, TOKEN, input);
    expect(a).toEqual(b);
    expect(a.ok).toBe(false);
    expect(capped.deps.fail).toHaveBeenCalled();
  });

  it("fails closed when the limiter denies or the answer is malformed", async () => {
    const denied = makeDeps(
      { status: "ok", sessionExpiresAt: EXPIRES },
      { allowed: async () => false },
    );
    expect((await runConfirmEmailChange(denied.deps, caller, TOKEN, input)).ok).toBe(false);
    expect(denied.rpc).not.toHaveBeenCalled();
    const bad = makeDeps({ nonsense: true });
    expect((await runConfirmEmailChange(bad.deps, caller, TOKEN, input)).ok).toBe(false);
  });
});

describe("sessions", () => {
  const item = {
    id: SESSION_ID,
    label: "Chrome on Windows",
    country: "PT",
    createdAt: "2027-01-01T00:00:00Z",
    lastSeenAt: "2027-01-02T00:00:00Z",
    current: true,
  };

  it("lists sessions and returns an empty list on malformed answers, limits or errors", async () => {
    expect(await runListAccountSessions(makeDeps([item]).deps, caller, TOKEN)).toEqual([item]);
    expect(await runListAccountSessions(makeDeps({ x: 1 }).deps, caller, TOKEN)).toEqual([]);
    expect(await runListAccountSessions(makeDeps([item]).deps, caller, null)).toEqual([]);
    const denied = makeDeps([item], { allowed: async () => false });
    expect(await runListAccountSessions(denied.deps, caller, TOKEN)).toEqual([]);
    expect(denied.rpc).not.toHaveBeenCalled();
  });

  it("revokes one session by public id and reports failure otherwise", async () => {
    const ok = makeDeps(true);
    expect(await runRevokeAccountSession(ok.deps, caller, TOKEN, { id: SESSION_ID })).toEqual({
      ok: true,
    });
    expect(ok.rpc.mock.calls[0]?.[1]).toMatchObject({ p_public_id: SESSION_ID });
    const no = makeDeps(false);
    expect(await runRevokeAccountSession(no.deps, caller, TOKEN, { id: SESSION_ID })).toMatchObject(
      {
        ok: false,
      },
    );
    const denied = makeDeps(true, { allowed: async () => false });
    expect((await runRevokeAccountSession(denied.deps, caller, TOKEN, { id: SESSION_ID })).ok).toBe(
      false,
    );
    expect(denied.rpc).not.toHaveBeenCalled();
  });

  it("revokes the other sessions with a rotated token and requires step-up", async () => {
    const ok = makeDeps({ status: "ok", sessionExpiresAt: EXPIRES });
    expect(await runRevokeOtherSessions(ok.deps, caller, TOKEN)).toEqual({
      ok: true,
      token: "N".repeat(43),
      expiresAt: EXPIRES,
    });
    const stepUp = makeDeps({ status: "step_up_required" });
    expect(await runRevokeOtherSessions(stepUp.deps, caller, TOKEN)).toMatchObject({
      ok: false,
      reason: AccountActionReason.StepUpRequired,
    });
    const denied = makeDeps(
      { status: "ok", sessionExpiresAt: EXPIRES },
      { allowed: async () => false },
    );
    expect((await runRevokeOtherSessions(denied.deps, caller, TOKEN)).ok).toBe(false);
    expect(denied.rpc).not.toHaveBeenCalled();
  });

  it("lists security events and ignores unknown kinds as a malformed answer", async () => {
    const events = [{ kind: "email_changed", createdAt: "2027-01-01T00:00:00Z" }];
    expect(await runListSecurityEvents(makeDeps(events).deps, caller, TOKEN)).toEqual(events);
    expect(
      await runListSecurityEvents(
        makeDeps([{ kind: "other", createdAt: "2027-01-01T00:00:00Z" }]).deps,
        caller,
        TOKEN,
      ),
    ).toEqual([]);
  });
});
