import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { AccountCaller, AccountDeps } from "@/lib/site/shop/account/account";
import {
  DATA_EXPORT_PER_ACCOUNT_HOUR,
  DATA_EXPORT_PER_IP_HOUR,
  DATA_EXPORT_SCOPE,
  runAccountDataExport,
} from "@/lib/site/shop/account/account-data-export";
import {
  ACCOUNT_DATA_EXPORT_ERROR_MESSAGE,
  DATA_EXPORT_ORDERS_MAX,
  DATA_EXPORT_SESSIONS_MAX,
  accountDataExportFilename,
  accountDataExportSchema,
} from "@/lib/site/shop/account/account-data-export-types";
import {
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
const NOW = Date.UTC(2026, 11, 3, 23, 59, 0);
const sessionOk = {
  status: "ok",
  email: EMAIL,
  locale: "pt",
  version: 1,
  credentials: ["email_code"],
  stepUpActive: true,
  expiresAt: "2027-02-01T00:00:00Z",
};
const FORBIDDEN_KEYS = [
  "id",
  "publicId",
  "accountId",
  "sessionId",
  "token",
  "tokenHash",
  "secretHash",
  "passwordHash",
  "password",
  "identifier",
  "googleSub",
  "ip",
  "ipHash",
  "internal",
  "notes",
  "customerEmail",
  "email_norm",
];

const validExport = () => ({
  format: "memoria-print-account-export",
  version: 1,
  exportedAt: "2026-12-03T10:00:00.123456+00:00",
  account: {
    email: EMAIL,
    language: "pt",
    createdAt: "2026-01-01T10:00:00+00:00",
    lastLoginAt: null,
  },
  signInMethods: ["email_code", "password"],
  sessions: [
    {
      label: "Chrome on Windows",
      country: "PT",
      createdAt: "2026-12-01T10:00:00+00:00",
      lastSeenAt: "2026-12-03T09:00:00+00:00",
      current: true,
    },
  ],
  securityEvents: [{ kind: "data_exported", createdAt: "2026-12-03T10:00:00+00:00" }],
  orders: {
    items: [
      {
        number: "MP-1001",
        status: "completed",
        createdAt: "2026-11-01T10:00:00+00:00",
        currency: "EUR",
        totalCents: 4500,
        itemCount: 2,
      },
    ],
    truncated: false,
  },
  favorites: [
    {
      productId: "11111111-1111-4111-8111-111111111111",
      name: "Print Lisboa",
      savedAt: "2026-11-02T10:00:00+00:00",
    },
  ],
  addresses: [
    {
      label: "Casa",
      name: "Ana Silva",
      line1: "Rua A 1",
      line2: null,
      city: "Lisboa",
      region: null,
      postalCode: "1000-001",
      country: "PT",
      createdAt: "2026-11-03T10:00:00+00:00",
    },
  ],
});

const first = <T>(items: T[]): T => {
  const item = items[0];
  if (item === undefined) throw new Error("empty");
  return item;
};

const keysOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => [key, ...keysOf(child)]);
  }
  return [];
};

const makeDeps = (answers: Record<string, unknown>, overrides: Partial<AccountDeps> = {}) => {
  const rpc = vi.fn(async (name: string, _args: Record<string, unknown>): Promise<unknown> => {
    const answer = answers[name];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const deps: AccountDeps = {
    secretProblem: () => null,
    rpc,
    allowed: vi.fn(async () => true),
    hmac: async (value) => `h:${value}`,
    codeHash: async () => null,
    newCode: () => "654321",
    newToken: () => "N",
    tokenHash: async (token) => `\\xhash-${token}`,
    sleep: vi.fn(async () => undefined),
    now: () => NOW,
    fail: vi.fn(),
    ...overrides,
  };
  return { deps, rpc };
};

describe("accountDataExportSchema", () => {
  it("accepts the documented shape", () => {
    expect(accountDataExportSchema.safeParse(validExport()).success).toBe(true);
  });

  it("never lists a forbidden key in the valid shape", () => {
    expect(keysOf(validExport()).filter((key) => FORBIDDEN_KEYS.includes(key))).toEqual([]);
  });

  it.each(FORBIDDEN_KEYS)("rejects an extra %s key at every level", (key) => {
    const top = { ...validExport(), [key]: "x" };
    expect(accountDataExportSchema.safeParse(top).success).toBe(false);
    const account = { ...validExport(), account: { ...validExport().account, [key]: "x" } };
    expect(accountDataExportSchema.safeParse(account).success).toBe(false);
    const session = validExport();
    session.sessions = [{ ...first(session.sessions), [key]: "x" }];
    expect(accountDataExportSchema.safeParse(session).success).toBe(false);
    const order = validExport();
    order.orders.items = [{ ...first(order.orders.items), [key]: "x" }];
    expect(accountDataExportSchema.safeParse(order).success).toBe(false);
    const address = validExport();
    address.addresses = [{ ...first(address.addresses), [key]: "x" }];
    expect(accountDataExportSchema.safeParse(address).success).toBe(false);
    const favorite = validExport();
    favorite.favorites = [{ ...first(favorite.favorites), [key]: "x" }];
    expect(accountDataExportSchema.safeParse(favorite).success).toBe(false);
  });

  it("rejects an unknown sign-in method and a wrong version or format", () => {
    expect(
      accountDataExportSchema.safeParse({ ...validExport(), signInMethods: ["hash"] }).success,
    ).toBe(false);
    expect(accountDataExportSchema.safeParse({ ...validExport(), version: 2 }).success).toBe(false);
    expect(accountDataExportSchema.safeParse({ ...validExport(), format: "other" }).success).toBe(
      false,
    );
  });

  it("caps the orders list", () => {
    const data = validExport();
    const item = first(data.orders.items);
    data.orders.items = Array.from({ length: DATA_EXPORT_ORDERS_MAX + 1 }, () => item);
    expect(accountDataExportSchema.safeParse(data).success).toBe(false);
  });
});

describe("accountDataExportFilename", () => {
  it("uses the UTC date", () => {
    expect(accountDataExportFilename(NOW)).toBe("memoria-print-data-2026-12-03.json");
  });
});

describe("runAccountDataExport", () => {
  it("returns the validated document as formatted JSON with a dated filename", async () => {
    const { deps, rpc } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerDataExport]: { status: "ok", export: validExport() },
    });
    const outcome = await runAccountDataExport(deps, caller, TOKEN);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.filename).toBe("memoria-print-data-2026-12-03.json");
    expect(JSON.parse(outcome.content)).toEqual(validExport());
    expect(
      keysOf(JSON.parse(outcome.content)).filter((key) => FORBIDDEN_KEYS.includes(key)),
    ).toEqual([]);
    const call = rpc.mock.calls.find(([name]) => name === ServiceRpc.CustomerDataExport);
    expect(call?.[1]).toEqual({ p_token_hash: `\\xhash-${TOKEN}` });
  });

  it("never lets a field outside the shape through", async () => {
    const leaky = { ...validExport(), passwordHash: "x" };
    const { deps } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerDataExport]: { status: "ok", export: leaky },
    });
    const outcome = await runAccountDataExport(deps, caller, TOKEN);
    expect(outcome).toEqual({
      ok: false,
      reason: AccountActionReason.Generic,
      message: ACCOUNT_DATA_EXPORT_ERROR_MESSAGE,
    });
    expect(deps.fail).toHaveBeenCalledWith("account_data_export_invalid_shape");
  });

  it("asks for a fresh step-up", async () => {
    const { deps } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerDataExport]: { status: "step_up_required" },
    });
    expect(await runAccountDataExport(deps, caller, TOKEN)).toEqual({
      ok: false,
      reason: AccountActionReason.StepUpRequired,
      message: ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
    });
  });

  it("answers step-up from the session view without spending a rate-limit slot", async () => {
    const allowed = vi.fn(async () => true);
    const { deps, rpc } = makeDeps(
      { [ServiceRpc.CustomerSessionGet]: { ...sessionOk, stepUpActive: false } },
      { allowed },
    );
    expect(await runAccountDataExport(deps, caller, TOKEN)).toEqual({
      ok: false,
      reason: AccountActionReason.StepUpRequired,
      message: ACCOUNT_STEP_UP_REQUIRED_MESSAGE,
    });
    expect(allowed).not.toHaveBeenCalled();
    expect(rpc.mock.calls.some(([name]) => name === ServiceRpc.CustomerDataExport)).toBe(false);
  });

  it("refuses without a token and does not call the database", async () => {
    const { deps, rpc } = makeDeps({});
    const outcome = await runAccountDataExport(deps, caller, null);
    expect(outcome.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a signed-out session without calling the export", async () => {
    const { deps, rpc } = makeDeps({ [ServiceRpc.CustomerSessionGet]: { status: "none" } });
    const outcome = await runAccountDataExport(deps, caller, TOKEN);
    expect(outcome.ok).toBe(false);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual([ServiceRpc.CustomerSessionGet]);
  });

  it("refuses an invalid answer from the database", async () => {
    const { deps } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerDataExport]: { status: "invalid" },
    });
    expect((await runAccountDataExport(deps, caller, TOKEN)).ok).toBe(false);
  });

  it("answers generically when the database call fails, without logging any detail", async () => {
    const { deps } = makeDeps({
      [ServiceRpc.CustomerSessionGet]: sessionOk,
      [ServiceRpc.CustomerDataExport]: new Error(`boom ${EMAIL}`),
    });
    const outcome = await runAccountDataExport(deps, caller, TOKEN);
    expect(outcome.ok).toBe(false);
    expect(JSON.stringify(vi.mocked(deps.fail).mock.calls)).not.toContain(EMAIL);
    expect(deps.fail).toHaveBeenCalledWith("account_data_export_failed");
  });

  it("limits by IP and by account, 5 per hour each, before touching the export", async () => {
    const allowed = vi.fn(async () => true);
    const { deps, rpc } = makeDeps({ [ServiceRpc.CustomerSessionGet]: sessionOk }, { allowed });
    await runAccountDataExport(deps, caller, TOKEN);
    expect(DATA_EXPORT_PER_IP_HOUR).toBe(5);
    expect(DATA_EXPORT_PER_ACCOUNT_HOUR).toBe(5);
    expect(allowed).toHaveBeenCalledWith(
      `${DATA_EXPORT_SCOPE}:ip:${caller.ipHash}`,
      DATA_EXPORT_PER_IP_HOUR,
      "1 hour",
    );
    expect(allowed).toHaveBeenCalledWith(
      `${DATA_EXPORT_SCOPE}:em:h:${EMAIL}`,
      DATA_EXPORT_PER_ACCOUNT_HOUR,
      "1 hour",
    );
    expect(rpc.mock.calls.some(([name]) => name === ServiceRpc.CustomerDataExport)).toBe(true);
  });

  it.each([`${DATA_EXPORT_SCOPE}:ip:`, `${DATA_EXPORT_SCOPE}:em:`])(
    "refuses when the %s limit is spent",
    async (prefix) => {
      const allowed = vi.fn(async (key: string) => !key.startsWith(prefix));
      const { deps, rpc } = makeDeps({ [ServiceRpc.CustomerSessionGet]: sessionOk }, { allowed });
      const outcome = await runAccountDataExport(deps, caller, TOKEN);
      expect(outcome.ok).toBe(false);
      expect(rpc.mock.calls.some(([name]) => name === ServiceRpc.CustomerDataExport)).toBe(false);
      expect(deps.fail).toHaveBeenCalledWith("account_data_export_rate_limited");
    },
  );
});

describe("customer_data_export migration", () => {
  const sql = readFileSync(
    "supabase/migrations/20270202001400_customer_data_export.sql",
    "utf8",
  ).replace(/^--.*$/gm, "");

  it("builds the document field by field and never reads secret or internal columns", () => {
    expect(sql).not.toMatch(/to_jsonb|row_to_json/i);
    expect(sql).not.toMatch(
      /secret_hash|identifier|prev_token_hash|ip_hash|public_id|failed_count/i,
    );
    expect(sql.replace(/p_token_hash/g, "")).not.toMatch(/token_hash/i);
  });

  it("requires a strict fresh step-up and is closed to every role but the service role", () => {
    expect(sql).toMatch(/customer_session_guard\(p_token_hash, true\)/);
    expect(sql).toMatch(
      /revoke all on function public\.customer_data_export\(bytea\) from public, anon, authenticated;/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.customer_data_export\(bytea\) to service_role;/,
    );
  });

  it("reads orders only through the own-orders function and logs the export", () => {
    expect(sql).toMatch(/public\.customer_orders_list\(p_token_hash/);
    expect(sql).not.toMatch(/from public\.orders|join public\.orders/i);
    expect(sql).toMatch(/customer_security_notice\(v_account, 'data_exported', true\)/);
  });

  it("caps sessions at the schema cap", () => {
    expect(sql).toContain(`c_sessions constant int := ${DATA_EXPORT_SESSIONS_MAX};`);
    expect(sql).toMatch(/limit c_sessions/);
  });
});
