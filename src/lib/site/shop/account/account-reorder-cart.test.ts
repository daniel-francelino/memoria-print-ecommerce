import { beforeEach, describe, expect, it, vi } from "vitest";

const CART_RPC = { Create: "shop_cart_create", Add: "shop_cart_add" } as const;
const MARKET = "33333333-3333-4333-8333-333333333333";
const VARIANT_A = "11111111-1111-4111-8111-111111111111";
const VARIANT_B = "22222222-2222-4222-8222-222222222222";
const VARIANT_C = "55555555-5555-4555-8555-555555555555";

type Line = { variantId: string; quantity: number };

const state = vi.hoisted(() => ({
  carts: new Map<string, { variantId: string; quantity: number }[]>(),
  calls: [] as { name: string; hash: string }[],
  cookies: [] as { value: string }[],
  requestCookie: undefined as string | undefined,
}));

const cartOf = (lines: Line[]) => ({
  marketId: "33333333-3333-4333-8333-333333333333",
  countryCode: "PT",
  currency: "EUR",
  revision: 1,
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  items: lines.map((line) => ({
    variantId: line.variantId,
    productId: "66666666-6666-4666-8666-666666666666",
    productName: "Print",
    sku: "SKU",
    quantity: line.quantity,
    available: true,
    unitPriceCents: 1000,
    lineCents: 1000 * line.quantity,
  })),
});

vi.mock("@tanstack/react-start", () => {
  const chain = { validator: () => chain, handler: (fn: unknown) => fn };
  return { createServerFn: () => chain };
});

vi.mock("@tanstack/react-start/server", () => ({
  getCookie: () => state.requestCookie,
  setCookie: (_name: string, value: string) => state.cookies.push({ value }),
  deleteCookie: vi.fn(),
  getRequestHeader: () => undefined,
  getRequestUrl: () => new URL("http://localhost"),
}));

vi.mock("@/lib/shared/supabase/service.server", () => ({
  ServiceRpc: {
    ShopCartCreate: "shop_cart_create",
    ShopCartAdd: "shop_cart_add",
    ShopCartGet: "shop_cart_get",
    ShopCartSetQuantity: "shop_cart_set_quantity",
    ShopCartRemove: "shop_cart_remove",
    ShopCartClear: "shop_cart_clear",
  },
  serviceRpc: async (name: string, args: Record<string, unknown>) => {
    const hash = String(args["p_token_hash"]);
    state.calls.push({ name, hash });
    if (name === CART_RPC.Create) {
      state.carts.set(hash, []);
      return cartOf([]);
    }
    const cart = state.carts.get(hash);
    if (!cart) throw new Error("cart_not_found");
    cart.push({ variantId: String(args["p_variant"]), quantity: Number(args["p_quantity"]) });
    return cartOf(cart);
  },
}));

vi.mock("@/lib/site/shop/rate-limit", () => ({ allowed: async () => true }));
vi.mock("@/lib/site/public/published-read", () => ({ readCached: async () => ({ kind: "none" }) }));
vi.mock("@/lib/site/shop/showcase-join", () => ({ withCartImages: (cart: unknown) => cart }));

import { createCartLineAdder } from "@/lib/site/shop/cart-core.server";

const createsOf = () => state.calls.filter((call) => call.name === CART_RPC.Create);
const addsOf = () => state.calls.filter((call) => call.name === CART_RPC.Add);

describe("createCartLineAdder", () => {
  beforeEach(() => {
    state.carts.clear();
    state.calls.length = 0;
    state.cookies.length = 0;
    state.requestCookie = undefined;
  });

  it("creates one cart and puts every line in it when the request has no cart cookie", async () => {
    const add = createCartLineAdder();
    const results = [
      await add(MARKET, VARIANT_A, 2),
      await add(MARKET, VARIANT_B, 1),
      await add(MARKET, VARIANT_C, 3),
    ];
    expect(results.every((result) => result.ok)).toBe(true);
    expect(createsOf()).toHaveLength(1);
    expect(new Set(addsOf().map((call) => call.hash)).size).toBe(1);
    expect(addsOf()[0]?.hash).toBe(createsOf()[0]?.hash);
    expect(state.carts.size).toBe(1);
    const [lines] = [...state.carts.values()];
    expect(lines?.map((line) => line.variantId)).toEqual([VARIANT_A, VARIANT_B, VARIANT_C]);
    expect(new Set(state.cookies.map((cookie) => cookie.value)).size).toBe(1);
  });

  it("keeps using the cart of the request cookie without creating another", async () => {
    state.requestCookie = "A".repeat(43);
    const hashOfCookie = "\\x" + (await sha256(state.requestCookie));
    state.carts.set(hashOfCookie, []);
    const add = createCartLineAdder();
    await add(MARKET, VARIANT_A, 1);
    await add(MARKET, VARIANT_B, 1);
    expect(createsOf()).toHaveLength(0);
    expect(state.carts.get(hashOfCookie)).toHaveLength(2);
  });
});

const sha256 = async (value: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
