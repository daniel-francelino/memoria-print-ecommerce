import { describe, expect, it, vi } from "vitest";
import { createFakePodProvider, FakeFailure } from "@/lib/shared/pod/fake";
import { PodQuoteConfidence, type PodQuote, type PodQuoteInput } from "@/lib/shared/pod/types";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";
import {
  compareShippingOptions,
  runShippingQuote,
  selectLiveOptions,
  type ShippingQuoteDeps,
} from "@/lib/site/shop/shipping-quote";
import {
  SHIPPING_OPTIONS_MAX,
  ShippingQuoteStatus,
  ShippingUnavailableReason,
} from "@/lib/site/shop/shipping-quote-types";

const VARIANT_A = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const VARIANT_B = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const EXPIRES = "2027-02-10T10:15:00.000Z";

const quote = (method: string, overrides: Partial<PodQuote> = {}): PodQuote => ({
  quoteRef: "q1",
  groupIndex: 0,
  itemReferenceIds: ["item-1"],
  shipmentMethodUid: method,
  itemsCents: 2400,
  shippingCents: 500,
  priceCents: 2900,
  currency: "EUR",
  minDeliveryDays: 2,
  maxDeliveryDays: 5,
  validUntil: EXPIRES,
  confidence: PodQuoteConfidence.Confirmed,
  unconfirmedReasons: [],
  details: null,
  ...overrides,
});

describe("selectLiveOptions", () => {
  it("sorts by price, then ETA max, then method and caps the list", () => {
    const result = selectLiveOptions(
      [
        quote("d", { shippingCents: 900 }),
        quote("b", { shippingCents: 500, maxDeliveryDays: 5 }),
        quote("a", { shippingCents: 500, maxDeliveryDays: 5 }),
        quote("c", { shippingCents: 500, maxDeliveryDays: 3 }),
        quote("e", { shippingCents: 100 }),
      ],
      1,
      "EUR",
    );
    expect(result.ok && result.options.map((option) => option.method)).toEqual(["e", "c", "a"]);
    expect(SHIPPING_OPTIONS_MAX).toBe(3);
  });

  it("puts a missing ETA after a known one at the same price", () => {
    expect(
      compareShippingOptions(
        { shippingCents: 1, etaMax: null, method: "a" },
        { shippingCents: 1, etaMax: 9, method: "b" },
      ),
    ).toBeGreaterThan(0);
  });

  it("keeps the cheapest quote per method", () => {
    const result = selectLiveOptions(
      [
        quote("m", { shippingCents: 800, groupIndex: 0 }),
        quote("m", { shippingCents: 600, groupIndex: 1 }),
      ],
      1,
      "EUR",
    );
    expect(result.ok && result.options).toHaveLength(1);
    expect(result.ok && result.options[0]?.shippingCents).toBe(600);
  });

  it("offers only methods from a single quote covering every item", () => {
    const split = [
      quote("a", { groupIndex: 0, itemReferenceIds: ["item-1"] }),
      quote("a", { groupIndex: 1, itemReferenceIds: ["item-2"] }),
    ];
    expect(selectLiveOptions(split, 2, "EUR")).toEqual({
      ok: false,
      reason: ShippingUnavailableReason.NoSingleQuote,
    });
    const whole = [quote("a", { itemReferenceIds: ["item-1", "item-2"] }), ...split];
    expect(selectLiveOptions(whole, 2, "EUR").ok).toBe(true);
  });

  it("rejects a quote without item references when several quotes were returned", () => {
    const unknown = [
      quote("a", { itemReferenceIds: null, groupIndex: 0 }),
      quote("a", { itemReferenceIds: null, groupIndex: 1 }),
    ];
    expect(selectLiveOptions(unknown, 2, "EUR").ok).toBe(false);
    expect(selectLiveOptions([unknown[0] as PodQuote], 2, "EUR").ok).toBe(true);
  });

  it("drops other currencies, missing prices and fractional cents", () => {
    const result = selectLiveOptions(
      [
        quote("usd", { currency: "USD" }),
        quote("none", { shippingCents: null }),
        quote("no-items", { itemsCents: null }),
        quote("half", { shippingCents: 10.5 }),
      ],
      1,
      "EUR",
    );
    expect(result).toEqual({ ok: false, reason: ShippingUnavailableReason.NoOptions });
  });
});

const context = (
  lines = [{ variantId: VARIANT_A, quantity: 2, productUid: "fake-frame-30x40" }],
) => ({
  status: "ok",
  cartHash: "hash-1",
  currency: "EUR",
  country: "PT",
  provider: "gelato",
  lines,
});

const stored = (options: unknown[]) => ({
  status: "ok",
  currency: "EUR",
  subtotalCents: 4800,
  expiresAt: EXPIRES,
  options,
});

const harness = (
  responses: { context?: unknown; record?: unknown },
  provider = createFakePodProvider(),
  timeoutMs = 50,
) => {
  const calls: { name: string; args: ServiceRpcArgs }[] = [];
  const quoteSpy = vi.fn((_code: string, input: PodQuoteInput) => provider.quote(input));
  const deps: ShippingQuoteDeps = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return name === ServiceRpc.ShopLiveQuoteContext ? responses.context : responses.record;
    },
    quote: quoteSpy,
    timeoutMs,
  };
  return { deps, calls, quoteSpy };
};

const request = {
  tokenHash: "\\x" + "11".repeat(32),
  input: { country: "PT", postalCode: "1000-001", city: "Lisboa" },
};

describe("runShippingQuote", () => {
  it("builds the provider request from the server cart, not from the browser", async () => {
    const { deps, quoteSpy } = harness({
      context: context(),
      record: stored([{ method: "fake-standard", shippingCents: 500, etaMin: 5, etaMax: 8 }]),
    });
    await runShippingQuote(deps, request);
    expect(quoteSpy).toHaveBeenCalledWith("gelato", {
      items: [{ productUid: "fake-frame-30x40", quantity: 2 }],
      shipTo: { country: "PT", postalCode: "1000-001", city: "Lisboa" },
      currency: "EUR",
    });
  });

  it("records the live options and returns what the database kept", async () => {
    const { deps, calls } = harness({
      context: context(),
      record: stored([
        { method: "fake-express", shippingCents: 1200, etaMin: 2, etaMax: 3 },
        { method: "fake-standard", shippingCents: 500, etaMin: 5, etaMax: 8 },
      ]),
    });
    const outcome = await runShippingQuote(deps, request);
    const record = calls.find((call) => call.name === ServiceRpc.ShopLiveQuoteRecord);
    expect(record?.args).toMatchObject({
      p_cart_hash: "hash-1",
      p_country: "PT",
      p_postal: "1000-001",
      p_currency: "EUR",
      p_options: [
        {
          method: "fake-standard",
          shippingCents: 500,
          itemsCents: 4800,
          etaMin: 5,
          etaMax: 8,
          quoteRef: "fake-quote-1",
        },
        { method: "fake-express", shippingCents: 1200 },
      ],
    });
    expect(outcome).toMatchObject({ ok: true, quote: { status: ShippingQuoteStatus.Ok } });
    if (outcome.ok && outcome.quote.status === ShippingQuoteStatus.Ok) {
      expect(outcome.quote.options.map((option) => option.method)).toEqual([
        "fake-standard",
        "fake-express",
      ]);
      expect(JSON.stringify(outcome)).not.toContain("quoteRef");
    }
  });

  it("reports disabled when the market has no live quote", async () => {
    const { deps, quoteSpy } = harness({ context: { status: "disabled" } });
    expect(await runShippingQuote(deps, request)).toEqual({
      ok: true,
      quote: { status: ShippingQuoteStatus.Disabled },
    });
    expect(quoteSpy).not.toHaveBeenCalled();
  });

  it("reports a blocked cart without calling the provider", async () => {
    const { deps, quoteSpy } = harness({ context: { status: "blocked" } });
    expect(await runShippingQuote(deps, request)).toEqual({
      ok: true,
      quote: {
        status: ShippingQuoteStatus.Unavailable,
        reason: ShippingUnavailableReason.CartBlocked,
      },
    });
    expect(quoteSpy).not.toHaveBeenCalled();
  });

  it.each([FakeFailure.ServerError, FakeFailure.Timeout, FakeFailure.Malformed])(
    "reports unavailable when the provider fails (%s)",
    async (failure) => {
      const { deps, calls } = harness({ context: context() }, createFakePodProvider({ failure }));
      expect(await runShippingQuote(deps, request)).toEqual({
        ok: true,
        quote: {
          status: ShippingQuoteStatus.Unavailable,
          reason: ShippingUnavailableReason.Provider,
        },
      });
      expect(calls.some((call) => call.name === ServiceRpc.ShopLiveQuoteRecord)).toBe(false);
    },
  );

  it("reports unavailable when the provider is slower than the budget", async () => {
    const slow = {
      ...createFakePodProvider(),
      quote: () => new Promise<PodQuote[]>(() => undefined),
    };
    const { deps } = harness({ context: context() }, slow, 5);
    expect(await runShippingQuote(deps, request)).toEqual({
      ok: true,
      quote: {
        status: ShippingQuoteStatus.Unavailable,
        reason: ShippingUnavailableReason.Provider,
      },
    });
  });

  it("reports unavailable with a clear reason when no single quote covers the cart", async () => {
    const lines = [
      { variantId: VARIANT_A, quantity: 1, productUid: "fake-frame-30x40" },
      { variantId: VARIANT_B, quantity: 1, productUid: "fake-poster-50x70" },
    ];
    const { deps, calls } = harness(
      { context: context(lines) },
      createFakePodProvider({ splitQuotes: true }),
    );
    expect(await runShippingQuote(deps, request)).toEqual({
      ok: true,
      quote: {
        status: ShippingQuoteStatus.Unavailable,
        reason: ShippingUnavailableReason.NoSingleQuote,
      },
    });
    expect(calls.some((call) => call.name === ServiceRpc.ShopLiveQuoteRecord)).toBe(false);
  });

  it("reports unavailable when the database keeps no option", async () => {
    const { deps } = harness({ context: context(), record: { status: "unavailable" } });
    expect(await runShippingQuote(deps, request)).toEqual({
      ok: true,
      quote: {
        status: ShippingQuoteStatus.Unavailable,
        reason: ShippingUnavailableReason.NoOptions,
      },
    });
  });

  it("fails closed when the database output is malformed", async () => {
    const { deps } = harness({ context: { status: "ok" } });
    expect(await runShippingQuote(deps, request)).toMatchObject({ ok: false });
  });

  it("returns a failure when the database call throws", async () => {
    const deps: ShippingQuoteDeps = {
      rpc: async () => {
        throw new Error("cart_not_found");
      },
      quote: async () => [],
      timeoutMs: 5,
    };
    expect(await runShippingQuote(deps, request)).toMatchObject({ ok: false });
  });
});
