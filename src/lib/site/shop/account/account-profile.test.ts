import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  profilePayload,
  runSaveAccountProfile,
  type AccountProfileDeps,
} from "@/lib/site/shop/account/account-profile";
import {
  ACCOUNT_PROFILE_CONFLICT_MESSAGE,
  ACCOUNT_PROFILE_INVALID_MESSAGE,
  ACCOUNT_PROFILE_SAVE_ERROR_MESSAGE,
  AccountProfileFailure,
  AccountProfileFailureKind,
  accountProfileInputSchema,
} from "@/lib/site/shop/account/account-profile-types";

const IP = "ab".repeat(32);
const FIRST = "Ana";
const LAST = "Silva";
const PHONE = "+351912345678";

const input = accountProfileInputSchema.parse({
  version: 3,
  firstName: FIRST,
  lastName: LAST,
  phone: PHONE,
  phoneCountry: "PT",
});

const makeDeps = (answer: unknown, overrides: Partial<AccountProfileDeps> = {}) => {
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => answer);
  const fail = vi.fn();
  const deps: AccountProfileDeps = {
    rpc,
    allowed: vi.fn(async () => true),
    tokenHash: async (token) => `\\xhash-${token}`,
    fail,
    ...overrides,
  };
  return { deps, rpc, fail };
};

describe("runSaveAccountProfile", () => {
  it("sends the normalised payload with the hashed token and version", async () => {
    const { deps, rpc } = makeDeps({
      status: "ok",
      version: 4,
      name: `${FIRST} ${LAST}`,
      firstName: FIRST,
      lastName: LAST,
      phone: PHONE,
      phoneCountry: "PT",
    });
    expect(await runSaveAccountProfile(deps, IP, "tok", input)).toEqual({
      ok: true,
      version: 4,
      profile: { firstName: FIRST, lastName: LAST, phone: PHONE, phoneCountry: "PT" },
    });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerProfileSet, {
      p_token_hash: "\\xhash-tok",
      p_version: 3,
      p_profile: { firstName: FIRST, lastName: LAST, phone: PHONE, phoneCountry: "PT" },
    });
    expect(profilePayload(input)).not.toHaveProperty("version");
  });

  it("returns cleared values as null", async () => {
    const { deps } = makeDeps({
      status: "ok",
      version: 5,
      name: null,
      firstName: null,
      lastName: null,
      phone: null,
      phoneCountry: null,
    });
    expect(await runSaveAccountProfile(deps, IP, "tok", input)).toEqual({
      ok: true,
      version: 5,
      profile: { firstName: null, lastName: null, phone: null, phoneCountry: null },
    });
  });

  it("keeps the current version of a conflict when present", async () => {
    expect(
      await runSaveAccountProfile(
        makeDeps({ status: "conflict", version: 7 }).deps,
        IP,
        "tok",
        input,
      ),
    ).toEqual({
      ok: false,
      kind: AccountProfileFailureKind.Conflict,
      message: ACCOUNT_PROFILE_CONFLICT_MESSAGE,
      version: 7,
    });
  });

  it("maps conflict, invalid and none", async () => {
    expect(
      await runSaveAccountProfile(makeDeps({ status: "conflict" }).deps, IP, "tok", input),
    ).toEqual({
      ok: false,
      kind: AccountProfileFailureKind.Conflict,
      message: ACCOUNT_PROFILE_CONFLICT_MESSAGE,
    });
    expect(
      await runSaveAccountProfile(makeDeps({ status: "invalid" }).deps, IP, "tok", input),
    ).toEqual({
      ok: false,
      kind: AccountProfileFailureKind.Invalid,
      message: ACCOUNT_PROFILE_INVALID_MESSAGE,
    });
    expect(
      await runSaveAccountProfile(makeDeps({ status: "none" }).deps, IP, "tok", input),
    ).toEqual({
      ok: false,
      kind: AccountProfileFailureKind.Generic,
      message: ACCOUNT_PROFILE_SAVE_ERROR_MESSAGE,
    });
  });

  it("refuses without a token and does not call the database", async () => {
    const { deps, rpc } = makeDeps({ status: "ok" });
    const result = await runSaveAccountProfile(deps, IP, null, input);
    expect(result).toMatchObject({ ok: false, kind: AccountProfileFailureKind.Generic });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a malformed answer", async () => {
    const result = await runSaveAccountProfile(makeDeps({ status: "ok" }).deps, IP, "tok", input);
    expect(result).toMatchObject({ ok: false, kind: AccountProfileFailureKind.Generic });
  });

  it("stops when the rate limit is hit", async () => {
    const { deps, rpc, fail } = makeDeps({ status: "ok" }, { allowed: vi.fn(async () => false) });
    const result = await runSaveAccountProfile(deps, IP, "tok", input);
    expect(result).toMatchObject({ ok: false, kind: AccountProfileFailureKind.Generic });
    expect(rpc).not.toHaveBeenCalled();
    expect(fail).toHaveBeenCalledWith(AccountProfileFailure.RateLimited);
  });

  it("reports a thrown error without any personal data", async () => {
    const boom = vi.fn(async () => {
      throw new Error(`failed for ${FIRST} ${LAST} ${PHONE}`);
    });
    const { deps, fail } = makeDeps(null, { rpc: boom });
    const result = await runSaveAccountProfile(deps, IP, "tok", input);
    expect(result).toEqual({
      ok: false,
      kind: AccountProfileFailureKind.Generic,
      message: ACCOUNT_PROFILE_SAVE_ERROR_MESSAGE,
    });
    expect(fail).toHaveBeenCalledWith(AccountProfileFailure.SaveFailed);
    const logged = JSON.stringify([fail.mock.calls, result]);
    expect(logged).not.toContain(FIRST);
    expect(logged).not.toContain(PHONE);
  });

  it("keeps personal data out of every failure message", async () => {
    for (const answer of [{ status: "conflict" }, { status: "invalid" }, { status: "none" }]) {
      const result = await runSaveAccountProfile(makeDeps(answer).deps, IP, "tok", input);
      expect(JSON.stringify(result)).not.toContain(FIRST);
      expect(JSON.stringify(result)).not.toContain(PHONE);
    }
  });
});
