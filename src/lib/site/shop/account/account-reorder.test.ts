import { describe, expect, it, vi } from "vitest";
import { dbErrorMessage } from "@/lib/shared/auth/errors";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import {
  pickReorderMarket,
  reorderLineStatus,
  runReorderAccountOrder,
  type AccountReorderDeps,
} from "@/lib/site/shop/account/account-reorder";
import {
  AccountReorderFailure,
  ReorderFailureKind,
  ReorderLineStatus,
  reorderAccountOrderSchema,
  reorderLinesAnswerSchema,
} from "@/lib/site/shop/account/account-reorder-types";

const IP = "ab".repeat(32);
const NUMBER = "MP-2027-0001";
const VARIANT_A = "11111111-1111-4111-8111-111111111111";
const VARIANT_B = "22222222-2222-4222-8222-222222222222";
const ORDER_MARKET = "33333333-3333-4333-8333-333333333333";
const CART_MARKET = "44444444-4444-4444-8444-444444444444";
const DEFAULT_MARKET = "55555555-5555-4555-8555-555555555555";

const SELECTED_MARKET = "66666666-6666-4666-8666-666666666666";
const UNKNOWN_MARKET = "77777777-7777-4777-8777-777777777777";

const okAnswer = (marketOpen = true, lines = defaultLines()) => ({
  status: "ok",
  marketId: ORDER_MARKET,
  marketOpen,
  lines,
});
const defaultLines = () => [
  { variantId: VARIANT_A, name: "Print A", quantity: 2 },
  { variantId: VARIANT_B, name: "Print B", quantity: 1 },
];

const makeDeps = (answer: unknown, overrides: Partial<AccountReorderDeps> = {}) => {
  const rpc = vi.fn(async (_name: string, _args: Record<string, unknown>) => answer);
  const addLine = vi.fn(async (_market: string, _variant: string, _quantity: number) => ({
    ok: true as const,
  }));
  const deps: AccountReorderDeps = {
    rpc,
    allowed: vi.fn(async () => true),
    tokenHash: async (token) => `\\xhash-${token}`,
    fail: vi.fn(),
    cartMarket: vi.fn(async () => null),
    defaultMarket: vi.fn(async () => DEFAULT_MARKET),
    isOpenMarket: vi.fn(async (id: string) => id === SELECTED_MARKET),
    addLine,
    ...overrides,
  };
  return { deps, rpc, addLine };
};

describe("reorder schemas", () => {
  it("accepts only an order number as input", () => {
    expect(reorderAccountOrderSchema.safeParse({ number: NUMBER }).success).toBe(true);
    expect(reorderAccountOrderSchema.safeParse({ number: "" }).success).toBe(false);
    expect(reorderAccountOrderSchema.safeParse({}).success).toBe(false);
  });

  it("rejects lines carrying unexpected fields such as a price", () => {
    const withPrice = okAnswer(true, [
      { variantId: VARIANT_A, name: "Print", quantity: 1, priceCents: 100 } as never,
    ]);
    expect(reorderLinesAnswerSchema.safeParse(withPrice).success).toBe(false);
    expect(reorderLinesAnswerSchema.safeParse(okAnswer()).success).toBe(true);
  });
});

describe("reorderLineStatus", () => {
  it("maps the cart error messages to a reason", () => {
    expect(reorderLineStatus(dbErrorMessage("item_unavailable"))).toBe(
      ReorderLineStatus.Unavailable,
    );
    expect(reorderLineStatus(dbErrorMessage("cart_too_many_lines"))).toBe(ReorderLineStatus.Limit);
    expect(reorderLineStatus(dbErrorMessage("cart_quantity_too_large"))).toBe(
      ReorderLineStatus.Limit,
    );
    expect(reorderLineStatus(dbErrorMessage("market_not_open"))).toBe(ReorderLineStatus.Closed);
    expect(reorderLineStatus(dbErrorMessage("store_paused"))).toBe(ReorderLineStatus.Closed);
  });

  it("pins every real cart error code to its bucket", () => {
    const expected: Record<string, ReorderLineStatus> = {
      item_unavailable: ReorderLineStatus.Unavailable,
      cart_too_many_lines: ReorderLineStatus.Limit,
      cart_quantity_too_large: ReorderLineStatus.Limit,
      cart_quantity_invalid: ReorderLineStatus.Limit,
      market_not_open: ReorderLineStatus.Closed,
      store_paused: ReorderLineStatus.Closed,
      cart_market_mismatch: ReorderLineStatus.Failed,
      cart_not_found: ReorderLineStatus.Failed,
    };
    for (const [code, status] of Object.entries(expected)) {
      expect(reorderLineStatus(dbErrorMessage(code, "")), code).toBe(status);
    }
  });

  it("falls back to failed for anything else, including an empty message", () => {
    expect(reorderLineStatus("")).toBe(ReorderLineStatus.Failed);
    expect(reorderLineStatus("Muitas tentativas.")).toBe(ReorderLineStatus.Failed);
  });
});

describe("pickReorderMarket", () => {
  const order = { marketId: ORDER_MARKET, marketOpen: true };

  it("prefers the cart market, then the open order market, then the default", () => {
    expect(pickReorderMarket(CART_MARKET, order, DEFAULT_MARKET)).toBe(CART_MARKET);
    expect(pickReorderMarket(null, order, DEFAULT_MARKET)).toBe(ORDER_MARKET);
    expect(pickReorderMarket(null, { ...order, marketOpen: false }, DEFAULT_MARKET)).toBe(
      DEFAULT_MARKET,
    );
    expect(pickReorderMarket(null, { ...order, marketOpen: false }, null)).toBeNull();
  });
});

describe("runReorderAccountOrder", () => {
  it("asks the database only with the token hash and the order number", async () => {
    const { deps, rpc } = makeDeps(okAnswer());
    await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(rpc).toHaveBeenCalledWith(ServiceRpc.CustomerOrderReorderLines, {
      p_token_hash: "\\xhash-tok",
      p_number: NUMBER,
    });
  });

  it("adds each line with the server-side quantity in the order market", async () => {
    const { deps, addLine } = makeDeps(okAnswer());
    const out = await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(addLine.mock.calls).toEqual([
      [ORDER_MARKET, VARIANT_A, 2],
      [ORDER_MARKET, VARIANT_B, 1],
    ]);
    expect(out).toEqual({
      ok: true,
      added: 2,
      results: [
        { name: "Print A", status: ReorderLineStatus.Added },
        { name: "Print B", status: ReorderLineStatus.Added },
      ],
    });
  });

  it("uses the cart market when the cart has one", async () => {
    const { deps, addLine } = makeDeps(okAnswer(), { cartMarket: vi.fn(async () => CART_MARKET) });
    await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(addLine.mock.calls.map((call) => call[0])).toEqual([CART_MARKET, CART_MARKET]);
    expect(deps.defaultMarket).not.toHaveBeenCalled();
  });

  it("uses the selected open market over the order market when the cart is empty", async () => {
    const { deps, addLine } = makeDeps(okAnswer());
    await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER, marketId: SELECTED_MARKET });
    expect(addLine.mock.calls.map((call) => call[0])).toEqual([SELECTED_MARKET, SELECTED_MARKET]);
  });

  it("ignores a selected market that is not open and keeps the cart market first", async () => {
    const unknown = makeDeps(okAnswer());
    await runReorderAccountOrder(unknown.deps, IP, "tok", {
      number: NUMBER,
      marketId: UNKNOWN_MARKET,
    });
    expect(unknown.addLine.mock.calls.map((call) => call[0])).toEqual([ORDER_MARKET, ORDER_MARKET]);
    const cart = makeDeps(okAnswer(), { cartMarket: vi.fn(async () => CART_MARKET) });
    await runReorderAccountOrder(cart.deps, IP, "tok", {
      number: NUMBER,
      marketId: SELECTED_MARKET,
    });
    expect(cart.addLine.mock.calls.map((call) => call[0])).toEqual([CART_MARKET, CART_MARKET]);
  });

  it("falls back to the default open market when the order market is closed", async () => {
    const { deps, addLine } = makeDeps(okAnswer(false));
    await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(addLine.mock.calls.map((call) => call[0])).toEqual([DEFAULT_MARKET, DEFAULT_MARKET]);
  });

  it("answers market closed, without adding, when no market is open", async () => {
    const { deps, addLine } = makeDeps(okAnswer(false), { defaultMarket: vi.fn(async () => null) });
    const out = await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(out).toMatchObject({ ok: false, kind: ReorderFailureKind.MarketClosed });
    expect(addLine).not.toHaveBeenCalled();
  });

  it("answers market closed when every add is refused because the store is closed", async () => {
    const closed = dbErrorMessage("market_not_open");
    const { deps } = makeDeps(okAnswer(), {
      addLine: vi.fn(async () => ({ ok: false as const, message: closed })),
    });
    const out = await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(out).toMatchObject({ ok: false, kind: ReorderFailureKind.MarketClosed });
  });

  it("keeps the other lines when one is unavailable and reports the reason", async () => {
    const addLine = vi.fn(async (_market: string, variant: string, _quantity: number) =>
      variant === VARIANT_A
        ? { ok: false as const, message: dbErrorMessage("item_unavailable") }
        : { ok: true as const },
    );
    const { deps } = makeDeps(okAnswer(), { addLine });
    const out = await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(out).toEqual({
      ok: true,
      added: 1,
      results: [
        { name: "Print A", status: ReorderLineStatus.Unavailable },
        { name: "Print B", status: ReorderLineStatus.Added },
      ],
    });
  });

  it("reports a cart limit and turns a thrown add into a failed line", async () => {
    const addLine = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, message: dbErrorMessage("cart_too_many_lines") })
      .mockRejectedValueOnce(new Error("net"));
    const { deps } = makeDeps(okAnswer(), { addLine });
    const out = await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(out).toMatchObject({
      ok: true,
      added: 0,
      results: [{ status: ReorderLineStatus.Limit }, { status: ReorderLineStatus.Failed }],
    });
    expect(deps.fail).toHaveBeenCalledWith(AccountReorderFailure.AddFailed);
  });

  it("treats a foreign or unknown order as not found, without adding", async () => {
    const { deps, addLine } = makeDeps({ status: "not_found" });
    const out = await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(out).toMatchObject({ ok: false, kind: ReorderFailureKind.NotFound });
    expect(addLine).not.toHaveBeenCalled();
  });

  it("answers empty when no line is left to repeat", async () => {
    const { deps, addLine } = makeDeps(okAnswer(true, []));
    const out = await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(out).toMatchObject({ ok: false, kind: ReorderFailureKind.Empty });
    expect(addLine).not.toHaveBeenCalled();
  });

  it("fails closed without a token, on an expired session and on a malformed answer", async () => {
    const noToken = makeDeps(okAnswer());
    expect((await runReorderAccountOrder(noToken.deps, IP, null, { number: NUMBER })).ok).toBe(
      false,
    );
    expect(noToken.rpc).not.toHaveBeenCalled();
    for (const answer of [{ status: "none" }, { nope: 1 }, null]) {
      const { deps, addLine } = makeDeps(answer);
      expect((await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER })).ok).toBe(false);
      expect(addLine).not.toHaveBeenCalled();
    }
  });

  it("rate limits and logs a thrown database error", async () => {
    const limited = makeDeps(okAnswer(), { allowed: vi.fn(async () => false) });
    expect((await runReorderAccountOrder(limited.deps, IP, "tok", { number: NUMBER })).ok).toBe(
      false,
    );
    expect(limited.deps.fail).toHaveBeenCalledWith(AccountReorderFailure.RateLimited);
    expect(limited.rpc).not.toHaveBeenCalled();
    const broken = makeDeps(null, {
      rpc: vi.fn(async () => {
        throw new Error("db");
      }),
    });
    expect((await runReorderAccountOrder(broken.deps, IP, "tok", { number: NUMBER })).ok).toBe(
      false,
    );
    expect(broken.deps.fail).toHaveBeenCalledWith(AccountReorderFailure.LinesFailed);
  });

  it("fails once, without adding, when the cart cannot be read", async () => {
    const { deps, addLine } = makeDeps(okAnswer(), {
      cartMarket: vi.fn(async () => {
        throw new Error("cart");
      }),
    });
    const out = await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(out).toMatchObject({ ok: false, kind: ReorderFailureKind.Failed });
    expect(addLine).not.toHaveBeenCalled();
    expect(deps.fail).toHaveBeenCalledWith(AccountReorderFailure.MarketFailed);
  });

  it("reports a line above the per-item cap as a limit and keeps the others", async () => {
    const addLine = vi.fn(async (_market: string, variant: string, _quantity: number) =>
      variant === VARIANT_A
        ? { ok: false as const, message: dbErrorMessage("cart_quantity_too_large") }
        : { ok: true as const },
    );
    const { deps } = makeDeps(okAnswer(), { addLine });
    const out = await runReorderAccountOrder(deps, IP, "tok", { number: NUMBER });
    expect(out).toMatchObject({
      ok: true,
      added: 1,
      results: [{ status: ReorderLineStatus.Limit }, { status: ReorderLineStatus.Added }],
    });
  });
});
