import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isSameOrigin: vi.fn(),
  clientIp: vi.fn(),
  readCartToken: vi.fn(),
  hashIp: vi.fn(),
  hashOf: vi.fn(),
  allowed: vi.fn(),
  serviceRpc: vi.fn(),
  readProcessEnv: vi.fn(),
  readAccountToken: vi.fn(),
  runAccountSession: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let schema: { parse: (value: unknown) => unknown } | undefined;
    const builder = {
      validator: (value: { parse: (input: unknown) => unknown }) => {
        schema = value;
        return builder;
      },
      handler: (run: (arg: { data: unknown }) => unknown) => async (arg: { data: unknown }) =>
        run({ data: schema ? schema.parse(arg.data) : arg.data }),
    };
    return builder;
  },
}));
vi.mock("@/lib/site/shop/cart-cookie", () => ({
  isSameOrigin: mocks.isSameOrigin,
  clientIp: mocks.clientIp,
  readCartToken: mocks.readCartToken,
}));
vi.mock("@/lib/site/shop/account/account-cookie", () => ({
  readAccountToken: mocks.readAccountToken,
}));
vi.mock("@/lib/site/shop/account/account", () => ({ runAccountSession: mocks.runAccountSession }));
vi.mock("@/lib/site/shop/account/account-server.server", () => ({ buildDeps: () => ({}) }));
vi.mock("@/lib/site/shop/cart-core.server", () => ({ hashOf: mocks.hashOf }));
vi.mock("@/lib/site/shop/ip-hash", () => ({ hashIp: mocks.hashIp }));
vi.mock("@/lib/site/shop/rate-limit", () => ({ allowed: mocks.allowed }));
vi.mock("@/lib/shared/supabase/service.server", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  serviceRpc: mocks.serviceRpc,
  readProcessEnv: mocks.readProcessEnv,
}));

import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import { getShippingQuote } from "@/lib/site/shop/shipping-quote.functions";
import {
  ShippingQuoteStatus,
  ShippingUnavailableReason,
} from "@/lib/site/shop/shipping-quote-types";

type Input = Parameters<typeof getShippingQuote>[0];
const call = (arg: { data: unknown }) => getShippingQuote(arg as Input);

const ADDRESS = {
  country: "PT",
  firstName: "Ana",
  lastName: "Silva",
  postalCode: "1000-001",
  city: "Lisboa",
  line1: "Rua A 1",
};

const VARIANT = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const TOKEN_HASH = "\\x" + "22".repeat(32);

const readyContext = {
  status: "ok",
  cartHash: "hash-functions",
  currency: "EUR",
  country: "PT",
  provider: "gelato",
  lines: [{ variantId: VARIANT, quantity: 1, productUid: "fake-frame-30x40" }],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.isSameOrigin.mockReturnValue(true);
  mocks.clientIp.mockReturnValue("203.0.113.9");
  mocks.readCartToken.mockReturnValue("cart-token");
  mocks.hashIp.mockResolvedValue("ip-hash");
  mocks.hashOf.mockResolvedValue(TOKEN_HASH);
  mocks.allowed.mockResolvedValue(true);
  mocks.readProcessEnv.mockReturnValue(undefined);
  mocks.readAccountToken.mockReturnValue("account-token");
  mocks.runAccountSession.mockResolvedValue({
    view: { signedIn: true, email: "ana@example.com" },
  });
});

describe("getShippingQuote", () => {
  it("denies a request from another origin before any work", async () => {
    mocks.isSameOrigin.mockReturnValue(false);
    expect(await call({ data: ADDRESS })).toMatchObject({ ok: false, code: "denied" });
    expect(mocks.allowed).not.toHaveBeenCalled();
    expect(mocks.serviceRpc).not.toHaveBeenCalled();
  });

  it("requires a signed-in account before touching the cart", async () => {
    mocks.readAccountToken.mockReturnValue(null);
    expect(await call({ data: ADDRESS })).toMatchObject({ ok: false });
    expect(mocks.allowed).not.toHaveBeenCalled();
    expect(mocks.serviceRpc).not.toHaveBeenCalled();
  });

  it("denies a request without a client ip", async () => {
    mocks.clientIp.mockReturnValue(null);
    expect(await call({ data: ADDRESS })).toMatchObject({ ok: false, code: "denied" });
    expect(mocks.serviceRpc).not.toHaveBeenCalled();
  });

  it("answers not found when there is no cart token", async () => {
    mocks.readCartToken.mockReturnValue(null);
    expect(await call({ data: ADDRESS })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect(mocks.allowed).not.toHaveBeenCalled();
    expect(mocks.serviceRpc).not.toHaveBeenCalled();
  });

  it("denies when the ip cannot be hashed", async () => {
    mocks.hashIp.mockResolvedValue(null);
    expect(await call({ data: ADDRESS })).toMatchObject({ ok: false, code: "denied" });
  });

  it("stops at the per-ip rate limit", async () => {
    mocks.allowed.mockResolvedValue(false);
    expect(await call({ data: ADDRESS })).toMatchObject({
      ok: false,
      code: "unavailable",
    });
    expect(mocks.allowed).toHaveBeenCalledTimes(1);
    expect(mocks.serviceRpc).not.toHaveBeenCalled();
  });

  it("stops at the per-cart rate limit", async () => {
    mocks.allowed.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await call({ data: ADDRESS })).toMatchObject({
      ok: false,
      code: "unavailable",
    });
    expect(mocks.allowed).toHaveBeenCalledTimes(2);
    expect(mocks.serviceRpc).not.toHaveBeenCalled();
  });

  it.each([
    ["a country with three letters", { country: "PRT" }],
    ["a country with digits", { country: "P1" }],
    ["a control character", { ...ADDRESS, city: "Lis\u0000boa" }],
    ["a C1 control character", { ...ADDRESS, line1: "Rua\u0085X" }],
    ["a bidi override", { ...ADDRESS, line1: "Rua\u202EX" }],
    ["a zero width character", { ...ADDRESS, postalCode: "1000\u200B-001" }],
    ["a missing country", {}],
    ["a missing first name", { ...ADDRESS, firstName: undefined }],
  ])("rejects %s before any work", async (_name, data) => {
    await expect(call({ data })).rejects.toThrow();
    expect(mocks.allowed).not.toHaveBeenCalled();
    expect(mocks.serviceRpc).not.toHaveBeenCalled();
  });

  it("accepts an empty region and uppercases the country", async () => {
    mocks.serviceRpc.mockResolvedValueOnce({ status: "disabled" });
    const outcome = await call({
      data: { ...ADDRESS, country: " pt ", region: "" },
    });
    expect(outcome).toEqual({ ok: true, quote: { status: ShippingQuoteStatus.Disabled } });
    expect(mocks.serviceRpc).toHaveBeenCalledWith(ServiceRpc.ShopLiveQuoteContext, {
      p_token_hash: TOKEN_HASH,
      p_country: "PT",
    });
  });

  it("reports the provider as unavailable when no api key is configured", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.serviceRpc.mockResolvedValueOnce(readyContext);
    const outcome = await call({ data: ADDRESS });
    expect(outcome).toEqual({
      ok: true,
      quote: {
        status: ShippingQuoteStatus.Unavailable,
        reason: ShippingUnavailableReason.Provider,
      },
    });
    expect(mocks.serviceRpc).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).toContain("auth:-");
    logged.mockRestore();
  });
});
