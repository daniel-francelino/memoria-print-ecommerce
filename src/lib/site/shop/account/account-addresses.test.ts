import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  addressPayload,
  runCreateAccountAddress,
  runDeleteAccountAddress,
  runListAccountAddresses,
  runSetDefaultAccountAddress,
  runUpdateAccountAddress,
  type AccountAddressesDeps,
} from "@/lib/site/shop/account/account-addresses";
import {
  ACCOUNT_ADDRESSES_CONFLICT_MESSAGE,
  ACCOUNT_ADDRESSES_GONE_MESSAGE,
  ACCOUNT_ADDRESSES_LIMIT_MESSAGE,
  AccountAddressFailureKind,
  AccountAddressesFailure,
  accountAddressInputSchema,
  deleteAccountAddressSchema,
  setDefaultAccountAddressSchema,
  updateAccountAddressSchema,
  type AccountAddress,
} from "@/lib/site/shop/account/account-addresses-types";

const IP = "ab".repeat(32);
const ID = "11111111-1111-4111-8111-111111111111";

const input = {
  label: "Casa",
  firstName: "Ana",
  lastName: "Silva",
  line1: "Rua das Flores 10",
  line2: "3.º Esq",
  city: "Porto",
  region: "Porto",
  postalCode: "4000-001",
  country: "PT",
};

const stored: AccountAddress = {
  id: ID,
  label: "Casa",
  name: "Ana Silva",
  firstName: "Ana",
  lastName: "Silva",
  line1: "Rua das Flores 10",
  line2: "3.º Esq",
  city: "Porto",
  region: "Porto",
  postalCode: "4000-001",
  country: "PT",
  version: 1,
  isDefault: true,
};

const makeDeps = (answer: unknown, overrides: Partial<AccountAddressesDeps> = {}) => {
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => answer);
  const deps: AccountAddressesDeps = {
    rpc,
    allowed: vi.fn(async () => true),
    tokenHash: async (token) => `\\xhash-${token}`,
    fail: vi.fn(),
    ...overrides,
  };
  return { deps, rpc };
};

describe("address input schema", () => {
  it("accepts the checkout shipping fields plus an optional label", () => {
    expect(accountAddressInputSchema.safeParse(input).success).toBe(true);
    const { label: _label, line2: _line2, region: _region, ...required } = input;
    expect(accountAddressInputSchema.safeParse(required).success).toBe(true);
  });

  it("applies the checkout bounds and refuses control characters", () => {
    const bad = (patch: Record<string, string>) =>
      accountAddressInputSchema.safeParse({ ...input, ...patch }).success;
    expect(bad({ firstName: " " })).toBe(false);
    expect(bad({ lastName: "" })).toBe(false);
    expect(bad({ firstName: "a".repeat(26) })).toBe(false);
    expect(bad({ lastName: "a".repeat(26) })).toBe(false);
    expect(bad({ firstName: "a".repeat(25) })).toBe(true);
    expect(bad({ line1: "a".repeat(36) })).toBe(false);
    expect(bad({ line2: "a".repeat(36) })).toBe(false);
    expect(bad({ city: "a".repeat(31) })).toBe(false);
    expect(bad({ postalCode: "4000-0011111111" })).toBe(false);
    expect(bad({ region: "a".repeat(36) })).toBe(false);
    expect(bad({ label: "a".repeat(41) })).toBe(false);
    expect(bad({ line1: "Rua\n10" })).toBe(false);
    expect(bad({ label: "Ca\u0000sa" })).toBe(false);
    expect(bad({ country: "PRT" })).toBe(false);
    expect(bad({ country: "P1" })).toBe(false);
  });

  it("requires a state for AU, CA and US only", () => {
    const { region: _region, ...noRegion } = input;
    const parse = (country: string, extra: Record<string, string> = {}) =>
      accountAddressInputSchema.safeParse({ ...noRegion, postalCode: "90210", country, ...extra })
        .success;
    expect(parse("US")).toBe(false);
    expect(parse("CA")).toBe(false);
    expect(parse("AU")).toBe(false);
    expect(parse("US", { region: "CA" })).toBe(true);
    expect(parse("ES")).toBe(true);
  });

  it("validates update and delete payloads", () => {
    expect(
      updateAccountAddressSchema.safeParse({ id: ID, version: 1, address: input }).success,
    ).toBe(true);
    expect(
      updateAccountAddressSchema.safeParse({ id: ID, version: 0, address: input }).success,
    ).toBe(false);
    expect(
      updateAccountAddressSchema.safeParse({ id: "x", version: 1, address: input }).success,
    ).toBe(false);
    expect(deleteAccountAddressSchema.safeParse({ id: ID }).success).toBe(true);
    expect(deleteAccountAddressSchema.safeParse({}).success).toBe(false);
  });
});

describe("addressPayload", () => {
  it("sends only the address fields", () => {
    const payload = addressPayload({ ...input, accountId: "leak" } as typeof input);
    expect(Object.keys(payload).sort()).toEqual([...Object.keys(input), "name"].sort());
  });
});

describe("runListAccountAddresses", () => {
  it("sends only the token hash and returns the rows", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", items: [stored] });
    const out = await runListAccountAddresses(deps, IP, "tok");
    expect(out).toEqual({ ok: true, items: [stored] });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerAddressesList, {
      p_token_hash: "\\xhash-tok",
    });
  });

  it("fails closed without a token, on an expired session and on unexpected fields", async () => {
    const none = makeDeps({ status: "ok", items: [] });
    expect((await runListAccountAddresses(none.deps, IP, null)).ok).toBe(false);
    expect(none.rpc).not.toHaveBeenCalled();
    expect((await runListAccountAddresses(makeDeps({ status: "none" }).deps, IP, "tok")).ok).toBe(
      false,
    );
    const leak = makeDeps({ status: "ok", items: [{ ...stored, accountId: "leak" }] });
    expect((await runListAccountAddresses(leak.deps, IP, "tok")).ok).toBe(false);
  });

  it("rate limits and logs a thrown error without the payload", async () => {
    const limited = makeDeps({ status: "ok", items: [] }, { allowed: vi.fn(async () => false) });
    expect((await runListAccountAddresses(limited.deps, IP, "tok")).ok).toBe(false);
    expect(limited.deps.fail).toHaveBeenCalledWith(AccountAddressesFailure.RateLimited);
    expect(limited.rpc).not.toHaveBeenCalled();
    const broken = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("Rua das Flores 10");
      }),
    });
    expect((await runListAccountAddresses(broken.deps, IP, "tok")).ok).toBe(false);
    expect(broken.deps.fail).toHaveBeenCalledWith(AccountAddressesFailure.ListFailed);
  });
});

describe("runCreateAccountAddress", () => {
  it("passes the token hash and the address, never an account id", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", item: stored });
    const out = await runCreateAccountAddress(deps, IP, "tok", input);
    expect(out).toEqual({ ok: true, item: stored });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerAddressesCreate, {
      p_token_hash: "\\xhash-tok",
      p_address: addressPayload(input),
    });
  });

  it("reports the limit distinctly and treats other answers as generic failure", async () => {
    const limit = await runCreateAccountAddress(
      makeDeps({ status: "limit" }).deps,
      IP,
      "tok",
      input,
    );
    expect(limit).toEqual({
      ok: false,
      kind: AccountAddressFailureKind.Limit,
      message: ACCOUNT_ADDRESSES_LIMIT_MESSAGE,
    });
    for (const answer of [{ status: "none" }, { status: "invalid" }, { nope: 1 }, null]) {
      const out = await runCreateAccountAddress(makeDeps(answer).deps, IP, "tok", input);
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.kind).toBe(AccountAddressFailureKind.Generic);
    }
  });

  it("does not call the database without a token or over the rate limit", async () => {
    const noToken = makeDeps({ status: "ok", item: stored });
    expect((await runCreateAccountAddress(noToken.deps, IP, null, input)).ok).toBe(false);
    expect(noToken.rpc).not.toHaveBeenCalled();
    const limited = makeDeps({ status: "ok", item: stored }, { allowed: vi.fn(async () => false) });
    expect((await runCreateAccountAddress(limited.deps, IP, "tok", input)).ok).toBe(false);
    expect(limited.rpc).not.toHaveBeenCalled();
  });

  it("logs a thrown error with a fixed reason", async () => {
    const broken = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("db");
      }),
    });
    expect((await runCreateAccountAddress(broken.deps, IP, "tok", input)).ok).toBe(false);
    expect(broken.deps.fail).toHaveBeenCalledWith(AccountAddressesFailure.CreateFailed);
  });
});

describe("runUpdateAccountAddress", () => {
  const update = { id: ID, version: 1, address: input };

  it("sends the id, the version and the address", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", item: { ...stored, version: 2 } });
    const out = await runUpdateAccountAddress(deps, IP, "tok", update);
    expect(out).toEqual({ ok: true, item: { ...stored, version: 2 } });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerAddressesUpdate, {
      p_token_hash: "\\xhash-tok",
      p_id: ID,
      p_version: 1,
      p_address: addressPayload(input),
    });
  });

  it("separates conflict and not found", async () => {
    const conflict = await runUpdateAccountAddress(
      makeDeps({ status: "conflict" }).deps,
      IP,
      "tok",
      update,
    );
    expect(conflict).toEqual({
      ok: false,
      kind: AccountAddressFailureKind.Conflict,
      message: ACCOUNT_ADDRESSES_CONFLICT_MESSAGE,
    });
    const gone = await runUpdateAccountAddress(
      makeDeps({ status: "not_found" }).deps,
      IP,
      "tok",
      update,
    );
    expect(gone).toEqual({
      ok: false,
      kind: AccountAddressFailureKind.Gone,
      message: ACCOUNT_ADDRESSES_GONE_MESSAGE,
    });
  });

  it("logs a thrown error with a fixed reason", async () => {
    const broken = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("db");
      }),
    });
    expect((await runUpdateAccountAddress(broken.deps, IP, "tok", update)).ok).toBe(false);
    expect(broken.deps.fail).toHaveBeenCalledWith(AccountAddressesFailure.UpdateFailed);
  });
});

describe("runDeleteAccountAddress", () => {
  it("sends the id and succeeds on ok", async () => {
    const { deps, rpc } = makeDeps({ status: "ok" });
    expect(await runDeleteAccountAddress(deps, IP, "tok", { id: ID })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerAddressesDelete, {
      p_token_hash: "\\xhash-tok",
      p_id: ID,
    });
  });

  it("fails on an expired session, a bad answer, no token and a thrown error", async () => {
    for (const answer of [{ status: "none" }, { nope: 1 }, null]) {
      expect((await runDeleteAccountAddress(makeDeps(answer).deps, IP, "tok", { id: ID })).ok).toBe(
        false,
      );
    }
    const noToken = makeDeps({ status: "ok" });
    expect((await runDeleteAccountAddress(noToken.deps, IP, null, { id: ID })).ok).toBe(false);
    expect(noToken.rpc).not.toHaveBeenCalled();
    const broken = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("db");
      }),
    });
    expect((await runDeleteAccountAddress(broken.deps, IP, "tok", { id: ID })).ok).toBe(false);
    expect(broken.deps.fail).toHaveBeenCalledWith(AccountAddressesFailure.DeleteFailed);
  });
});

describe("runSetDefaultAccountAddress", () => {
  it("validates the payload", () => {
    expect(setDefaultAccountAddressSchema.safeParse({ id: ID }).success).toBe(true);
    expect(setDefaultAccountAddressSchema.safeParse({ id: "x" }).success).toBe(false);
    expect(setDefaultAccountAddressSchema.safeParse({}).success).toBe(false);
  });

  it("sends the token hash and the id and succeeds on ok", async () => {
    const { deps, rpc } = makeDeps({ status: "ok" });
    expect(await runSetDefaultAccountAddress(deps, IP, "tok", { id: ID })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerAddressSetDefault, {
      p_token_hash: "\\xhash-tok",
      p_id: ID,
    });
  });

  it("fails on none, not_found, a bad answer, no token, rate limit and a thrown error", async () => {
    for (const answer of [{ status: "none" }, { status: "not_found" }, { nope: 1 }, null]) {
      expect(
        (await runSetDefaultAccountAddress(makeDeps(answer).deps, IP, "tok", { id: ID })).ok,
      ).toBe(false);
    }
    const noToken = makeDeps({ status: "ok" });
    expect((await runSetDefaultAccountAddress(noToken.deps, IP, null, { id: ID })).ok).toBe(false);
    expect(noToken.rpc).not.toHaveBeenCalled();
    const limited = makeDeps({ status: "ok" }, { allowed: vi.fn(async () => false) });
    expect((await runSetDefaultAccountAddress(limited.deps, IP, "tok", { id: ID })).ok).toBe(false);
    expect(limited.rpc).not.toHaveBeenCalled();
    expect(limited.deps.fail).toHaveBeenCalledWith(AccountAddressesFailure.RateLimited);
    const broken = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("db");
      }),
    });
    expect((await runSetDefaultAccountAddress(broken.deps, IP, "tok", { id: ID })).ok).toBe(false);
    expect(broken.deps.fail).toHaveBeenCalledWith(AccountAddressesFailure.SetDefaultFailed);
  });

  it("requires isDefault in the stored address answers", async () => {
    const { isDefault: _isDefault, ...legacy } = stored;
    const out = await runListAccountAddresses(
      makeDeps({ status: "ok", items: [legacy] }).deps,
      IP,
      "tok",
    );
    expect(out.ok).toBe(false);
  });
});
