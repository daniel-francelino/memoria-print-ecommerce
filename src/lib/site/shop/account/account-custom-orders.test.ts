import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { runListAccountCustomOrders } from "@/lib/site/shop/account/account-custom-orders";
import {
  AccountCustomOrdersFailure,
  customOrderSummarySchema,
} from "@/lib/site/shop/account/account-custom-orders-types";
import type { AccountOrdersDeps } from "@/lib/site/shop/account/account-orders";

const IP = "ab".repeat(32);
const item = {
  number: "OS-2027-0001",
  status: "in_progress",
  createdAt: "2027-01-01T12:00:00Z",
  dueDate: "2027-02-01",
  awaitingApproval: true,
  hasPortalLink: true,
};

const makeDeps = (answer: unknown, overrides: Partial<AccountOrdersDeps> = {}) => {
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => answer);
  const deps: AccountOrdersDeps = {
    rpc,
    allowed: vi.fn(async () => true),
    tokenHash: async (token) => `\\xhash-${token}`,
    fail: vi.fn(),
    ...overrides,
  };
  return { deps, rpc };
};

describe("runListAccountCustomOrders", () => {
  it("sends only the hashed token", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", items: [item] });
    expect(await runListAccountCustomOrders(deps, IP, "tok")).toEqual({ ok: true, items: [item] });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerCustomOrdersList, {
      p_token_hash: "\\xhash-tok",
    });
  });

  it("fails without a cookie and does not call the database", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", items: [] });
    expect((await runListAccountCustomOrders(deps, IP, null)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed when rate limited", async () => {
    const { deps, rpc } = makeDeps(
      { status: "ok", items: [] },
      { allowed: vi.fn(async () => false) },
    );
    expect((await runListAccountCustomOrders(deps, IP, "tok")).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(deps.fail).toHaveBeenCalledWith(AccountCustomOrdersFailure.RateLimited);
  });

  it("fails on a signed-out answer", async () => {
    const { deps } = makeDeps({ status: "none" });
    expect((await runListAccountCustomOrders(deps, IP, "tok")).ok).toBe(false);
  });

  it("rejects an answer that carries a token or password", async () => {
    const { deps } = makeDeps({
      status: "ok",
      items: [{ ...item, token: "secret", password: "ABC234" }],
    });
    expect((await runListAccountCustomOrders(deps, IP, "tok")).ok).toBe(false);
  });

  it("logs and fails when the database throws", async () => {
    const { deps } = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    expect((await runListAccountCustomOrders(deps, IP, "tok")).ok).toBe(false);
    expect(deps.fail).toHaveBeenCalledWith(AccountCustomOrdersFailure.ListFailed);
  });
});

describe("customer_custom_orders_list migration", () => {
  const sql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20270202001500_customer_custom_orders.sql"),
    "utf8",
  );

  it("limits awaiting approval to the statuses where the portal allows approval", () => {
    expect(sql).toContain("o.status in ('confirmed', 'in_progress', 'ready')");
  });

  it("requires an art version awaiting approval", () => {
    expect(sql).toContain("x.state = 'awaiting'");
    expect(sql).toContain("i.stage = 'approval'");
  });
});

describe("customOrderSummarySchema", () => {
  it("accepts a summary without a due date", () => {
    expect(customOrderSummarySchema.safeParse({ ...item, dueDate: null }).success).toBe(true);
  });

  it("rejects unknown fields", () => {
    expect(customOrderSummarySchema.safeParse({ ...item, portalUrl: "/o/x" }).success).toBe(false);
  });
});
