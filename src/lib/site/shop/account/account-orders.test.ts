import { describe, expect, it, vi } from "vitest";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  runGetAccountOrder,
  runListAccountOrders,
  runUpdateAccountCurrency,
  runUpdateAccountPreferences,
  type AccountOrdersDeps,
} from "@/lib/site/shop/account/account-orders";
import {
  AccountOrdersFailure,
  getAccountOrderSchema,
  accountOrderSchema,
  orderSummarySchema,
  listAccountOrdersSchema,
  updateAccountCurrencySchema,
  updateAccountPreferencesSchema,
} from "@/lib/site/shop/account/account-orders-types";

const IP = "ab".repeat(32);
const PRODUCT = "11111111-1111-4111-8111-111111111111";
const VARIANT = "22222222-2222-4222-8222-222222222222";
const summary = {
  code: "MP-7K2Q-9XM4",
  status: "confirmed",
  createdAt: "2027-01-01T12:00:00Z",
  currency: "EUR",
  totalCents: 1990,
  itemCount: 2,
  shipToName: "Ana Silva",
  items: [
    {
      productId: PRODUCT,
      variantId: VARIANT,
      name: "Print",
      sizeLabel: "30x40",
      quantity: 2,
      image: null,
    },
  ],
};
const order = {
  code: "MP-7K2Q-9XM4",
  status: "confirmed",
  createdAt: "2027-01-01T12:00:00Z",
  confirmedAt: null,
  completedAt: null,
  cancelledAt: null,
  deliveryMethod: "ship",
  currency: "EUR",
  etaMinDays: 3,
  etaMaxDays: 5,
  chargesCents: 0,
  totalCents: 1990,
  deliveryAddress: {
    name: "Ana Silva",
    line1: "Rua A 1",
    line2: null,
    city: "Porto",
    region: null,
    postalCode: "4000-001",
    country: "PT",
  },
  subtotalCents: 1990,
  shippingCents: 0,
  taxCents: 0,
  payment: { method: "card", brand: null, last4: null },
  lines: [
    {
      productId: PRODUCT,
      variantId: VARIANT,
      name: "Print",
      sizeLabel: "30x40",
      quantity: 2,
      unitCents: 995,
      lineCents: 1990,
      image: null,
    },
  ],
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

describe("runListAccountOrders", () => {
  const input = { cursor: null, limit: 10 };

  it("sends only the hashed token, never an account or e-mail", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", items: [summary], next: null });
    const result = await runListAccountOrders(deps, IP, "tok", input);
    expect(result).toEqual({ ok: true, items: [{ ...summary, number: summary.code }], next: null });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerOrdersList, {
      p_token_hash: "\\xhash-tok",
      p_cursor: null,
      p_limit: 10,
    });
  });

  it("fails without a cookie and does not call the database", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", items: [], next: null });
    expect((await runListAccountOrders(deps, IP, null, input)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails on a signed-out answer", async () => {
    const { deps } = makeDeps({ status: "none" });
    expect((await runListAccountOrders(deps, IP, "tok", input)).ok).toBe(false);
  });

  it("rejects summaries carrying extra fields", async () => {
    const { deps } = makeDeps({
      status: "ok",
      items: [{ ...summary, customerEmail: "a@b.pt" }],
      next: null,
    });
    expect((await runListAccountOrders(deps, IP, "tok", input)).ok).toBe(false);
  });

  it("fails closed when rate limited", async () => {
    const { deps, rpc } = makeDeps(
      { status: "ok", items: [], next: null },
      { allowed: vi.fn(async () => false) },
    );
    expect((await runListAccountOrders(deps, IP, "tok", input)).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(deps.fail).toHaveBeenCalledWith(AccountOrdersFailure.RateLimited);
  });

  it("logs and fails when the rpc throws", async () => {
    const { deps } = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    expect((await runListAccountOrders(deps, IP, "tok", input)).ok).toBe(false);
    expect(deps.fail).toHaveBeenCalledWith(AccountOrdersFailure.ListFailed);
  });
});

describe("runGetAccountOrder", () => {
  it("returns the tracking order shape", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", order });
    const result = await runGetAccountOrder(deps, IP, "tok", { number: "MP-1" });
    expect(result).toEqual({ ok: true, order: { ...order, number: order.code } });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerOrderGet, {
      p_token_hash: "\\xhash-tok",
      p_number: "MP-1",
    });
  });

  it("strips fields outside the tracking view", async () => {
    const { deps } = makeDeps({ status: "ok", order: { ...order, customerEmail: "a@b.pt" } });
    const result = await runGetAccountOrder(deps, IP, "tok", { number: "MP-1" });
    expect(result).toEqual({ ok: true, order: { ...order, number: order.code } });
  });

  it("defaults the account-only fields when the answer lacks them", () => {
    const { deliveryAddress, payment, ...rest } = order;
    const parsed = accountOrderSchema.parse(rest);
    expect(deliveryAddress).not.toBeNull();
    expect(payment).not.toBeNull();
    expect(parsed.deliveryAddress).toBeNull();
    expect(parsed.payment).toBeNull();
  });

  it("flags not_found without distinguishing foreign from unknown", async () => {
    const { deps } = makeDeps({ status: "not_found" });
    const result = await runGetAccountOrder(deps, IP, "tok", { number: "MP-9" });
    expect(result).toMatchObject({ ok: false, notFound: true });
  });

  it("does not report not_found for a signed-out answer", async () => {
    const { deps } = makeDeps({ status: "none" });
    const result = await runGetAccountOrder(deps, IP, "tok", { number: "MP-1" });
    expect(result).toMatchObject({ ok: false, notFound: false });
  });
});

describe("runUpdateAccountPreferences", () => {
  const input = { locale: "en" as const, version: 3 };

  it("returns the new version", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", version: 4 });
    expect(await runUpdateAccountPreferences(deps, IP, "tok", input)).toEqual({
      ok: true,
      version: 4,
    });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerAccountPreferencesSet, {
      p_token_hash: "\\xhash-tok",
      p_locale: "en",
      p_version: 3,
    });
  });

  it("flags a version conflict", async () => {
    const { deps } = makeDeps({ status: "conflict", version: 5 });
    expect(await runUpdateAccountPreferences(deps, IP, "tok", input)).toMatchObject({
      ok: false,
      conflict: true,
    });
  });

  it("fails without a cookie", async () => {
    const { deps, rpc } = makeDeps({ status: "ok", version: 4 });
    expect(await runUpdateAccountPreferences(deps, IP, null, input)).toMatchObject({
      ok: false,
      conflict: false,
    });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("runUpdateAccountCurrency", () => {
  it("sends only the hashed token and the currency", async () => {
    const { deps, rpc } = makeDeps({ status: "ok" });
    expect(await runUpdateAccountCurrency(deps, IP, "tok", { currency: "USD" })).toEqual({
      ok: true,
    });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerAccountCurrencySet, {
      p_token_hash: "\\xhash-tok",
      p_currency: "USD",
    });
  });

  it("fails without a cookie, on an invalid answer and when rate limited", async () => {
    const none = makeDeps({ status: "ok" });
    expect(await runUpdateAccountCurrency(none.deps, IP, null, { currency: "EUR" })).toEqual({
      ok: false,
    });
    expect(none.rpc).not.toHaveBeenCalled();
    const invalid = makeDeps({ status: "invalid" });
    expect(await runUpdateAccountCurrency(invalid.deps, IP, "tok", { currency: "EUR" })).toEqual({
      ok: false,
    });
    const limited = makeDeps({ status: "ok" }, { allowed: vi.fn(async () => false) });
    expect(await runUpdateAccountCurrency(limited.deps, IP, "tok", { currency: "EUR" })).toEqual({
      ok: false,
    });
    expect(limited.rpc).not.toHaveBeenCalled();
  });

  it("fails when the database throws", async () => {
    const { deps } = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("down");
      }),
    });
    expect(await runUpdateAccountCurrency(deps, IP, "tok", { currency: "EUR" })).toEqual({
      ok: false,
    });
  });
});

describe("input schemas", () => {
  it("accepts only three-letter uppercase currency codes", () => {
    expect(updateAccountCurrencySchema.safeParse({ currency: "EUR" }).success).toBe(true);
    expect(updateAccountCurrencySchema.safeParse({ currency: "eur" }).success).toBe(false);
    expect(updateAccountCurrencySchema.safeParse({ currency: "EURO" }).success).toBe(false);
  });

  it("bounds the page size and cursor", () => {
    expect(listAccountOrdersSchema.safeParse({ cursor: null, limit: 20 }).success).toBe(true);
    expect(listAccountOrdersSchema.safeParse({ cursor: null, limit: 21 }).success).toBe(false);
    expect(listAccountOrdersSchema.safeParse({ cursor: null, limit: 0 }).success).toBe(false);
    expect(listAccountOrdersSchema.safeParse({ cursor: "x'; drop", limit: 5 }).success).toBe(false);
  });

  it("bounds the order number and locale", () => {
    expect(getAccountOrderSchema.safeParse({ number: "" }).success).toBe(false);
    expect(getAccountOrderSchema.safeParse({ number: "A".repeat(41) }).success).toBe(false);
    expect(updateAccountPreferencesSchema.safeParse({ locale: "pt-PT", version: 1 }).success).toBe(
      false,
    );
    expect(updateAccountPreferencesSchema.safeParse({ locale: "PT", version: 1 }).success).toBe(
      false,
    );
    expect(updateAccountPreferencesSchema.safeParse({ locale: "es", version: 1 }).success).toBe(
      true,
    );
  });
});

describe("order summary contract", () => {
  it("requires the public code and drops the internal number", () => {
    const { code, ...legacy } = summary;
    expect(orderSummarySchema.safeParse({ ...legacy, number: "OS-2027-0001" }).success).toBe(false);
    const parsed = orderSummarySchema.parse(summary);
    expect(parsed.code).toBe(code);
    expect(parsed.number).toBe(code);
  });
});

describe("order summary account fields", () => {
  it("defaults shipToName and items for older answers", () => {
    const { shipToName, items, ...legacy } = summary;
    expect(shipToName).toBe("Ana Silva");
    expect(items).toHaveLength(1);
    const parsed = orderSummarySchema.parse(legacy);
    expect(parsed.shipToName).toBeNull();
    expect(parsed.items).toEqual([]);
  });

  it("defaults sizeLabel and image of an item", () => {
    const parsed = orderSummarySchema.parse({
      ...summary,
      items: [{ productId: PRODUCT, variantId: VARIANT, name: "Print", quantity: 1 }],
    });
    expect(parsed.items[0]).toMatchObject({ sizeLabel: null, image: null });
  });
});
