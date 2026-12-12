import { describe, expect, it, vi } from "vitest";
import { createFakePodProvider, FakeFailure } from "@/lib/shared/pod/fake";
import {
  createGelatoPodProvider,
  type GelatoFetch,
} from "@/lib/shared/pod/gelato/gelato-provider.server";
import {
  GELATO_QUOTE_CONTRACT_REASON,
  GELATO_QUOTE_COUNTRY_LEVEL_REASON,
} from "@/lib/shared/pod/gelato/unconfirmed";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodQuoteConfidence, type PodQuote, type PodQuoteInput } from "@/lib/shared/pod/types";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";
import {
  compareShippingOptions,
  runShippingQuote,
  selectLiveOptions,
  type ShippingQuoteDeps,
} from "@/lib/site/shop/shipping-quote";
import { createShippingQuoteCache } from "@/lib/site/shop/shipping-quote-cache";
import {
  ShippingQuoteStatus,
  ShippingUnavailableReason,
} from "@/lib/site/shop/shipping-quote-types";

const VARIANT_A = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const VARIANT_B = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const EXPIRES = "2027-02-10T10:15:00.000Z";
const ONE_LINE = [VARIANT_A];
const TWO_LINES = [VARIANT_A, VARIANT_B];

const quote = (method: string, overrides: Partial<PodQuote> = {}): PodQuote => ({
  quoteRef: "q1",
  groupIndex: 0,
  itemReferenceIds: ["item-1"],
  shipmentMethodUid: method,
  itemsCents: 2400,
  itemCostsCents: { "item-1": 2400 },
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
  it("sorts by price, then ETA max, then method", () => {
    const result = selectLiveOptions(
      [
        quote("d", { shippingCents: 900 }),
        quote("b", { shippingCents: 500, maxDeliveryDays: 5 }),
        quote("a", { shippingCents: 500, maxDeliveryDays: 5 }),
        quote("c", { shippingCents: 500, maxDeliveryDays: 3 }),
        quote("e", { shippingCents: 100 }),
      ],
      ONE_LINE,
      "EUR",
    );
    expect(result.ok && result.options.map((option) => option.method)).toEqual([
      "e",
      "c",
      "a",
      "b",
      "d",
    ]);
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
      ONE_LINE,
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
    expect(selectLiveOptions(split, TWO_LINES, "EUR")).toEqual({
      ok: false,
      reason: ShippingUnavailableReason.NoSingleQuote,
    });
    const whole = [
      quote("a", {
        itemReferenceIds: ["item-1", "item-2"],
        itemCostsCents: { "item-1": 1200, "item-2": 1200 },
      }),
      ...split,
    ];
    expect(selectLiveOptions(whole, TWO_LINES, "EUR").ok).toBe(true);
  });

  it("rejects any quote without item references, even a single one", () => {
    const unknown = [
      quote("a", { itemReferenceIds: null, groupIndex: 0 }),
      quote("a", { itemReferenceIds: null, groupIndex: 1 }),
    ];
    expect(selectLiveOptions(unknown, TWO_LINES, "EUR")).toEqual({
      ok: false,
      reason: ShippingUnavailableReason.NoSingleQuote,
    });
    expect(selectLiveOptions([unknown[0] as PodQuote], ONE_LINE, "EUR")).toEqual({
      ok: false,
      reason: ShippingUnavailableReason.NoSingleQuote,
    });
  });

  it("sends every offered method, cheapest first, so the database can keep the fastest", () => {
    const result = selectLiveOptions(
      [
        quote("a", { shippingCents: 100, maxDeliveryDays: 10 }),
        quote("b", { shippingCents: 200, maxDeliveryDays: 9 }),
        quote("c", { shippingCents: 300, maxDeliveryDays: 8 }),
        quote("d", { shippingCents: 400, maxDeliveryDays: 1 }),
      ],
      ONE_LINE,
      "EUR",
    );
    expect(result.ok && result.options.map((option) => option.method)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("ignores quotes whose provider contract is unconfirmed unless explicitly allowed", () => {
    const unconfirmed = quote("a", {
      confidence: PodQuoteConfidence.Unconfirmed,
      unconfirmedReasons: [GELATO_QUOTE_CONTRACT_REASON],
    });
    expect(selectLiveOptions([unconfirmed], ONE_LINE, "EUR")).toEqual({
      ok: false,
      reason: ShippingUnavailableReason.NoOptions,
    });
    expect(selectLiveOptions([unconfirmed], ONE_LINE, "EUR", true).ok).toBe(true);
  });

  it("keeps quotes that are only country-level approximations", () => {
    const countryLevel = quote("a", {
      confidence: PodQuoteConfidence.Unconfirmed,
      unconfirmedReasons: [GELATO_QUOTE_COUNTRY_LEVEL_REASON],
    });
    expect(selectLiveOptions([countryLevel], ONE_LINE, "EUR").ok).toBe(true);
  });

  it("builds one line item per cart line from the per-item costs, in cart order", () => {
    const result = selectLiveOptions(
      [
        quote("a", {
          itemReferenceIds: ["item-1", "item-2"],
          itemsCents: 2278,
          itemCostsCents: { "item-2": 1500, "item-1": 778 },
        }),
      ],
      TWO_LINES,
      "EUR",
    );
    expect(result.ok && result.options[0]?.lineItems).toEqual([
      { variantId: VARIANT_A, itemsCents: 778 },
      { variantId: VARIANT_B, itemsCents: 1500 },
    ]);
  });

  it("drops the quote when one cart line has no cost", () => {
    const partial = quote("a", {
      itemReferenceIds: ["item-1", "item-2"],
      itemCostsCents: { "item-1": 2400 },
    });
    expect(selectLiveOptions([partial], TWO_LINES, "EUR")).toEqual({
      ok: false,
      reason: ShippingUnavailableReason.NoSingleQuote,
    });
  });

  it.each([
    ["costs are missing", { itemCostsCents: null }],
    ["the costs do not add up to the items total", { itemCostsCents: { "item-1": 2300 } }],
    ["a cost has fractional cents", { itemCostsCents: { "item-1": 2400.5 } }],
    ["a cost is negative", { itemCostsCents: { "item-1": -2400 } }],
  ])("drops the quote when %s", (_label, overrides) => {
    expect(selectLiveOptions([quote("a", overrides)], ONE_LINE, "EUR")).toEqual({
      ok: false,
      reason: ShippingUnavailableReason.NoSingleQuote,
    });
  });

  it("drops other currencies, missing prices and fractional cents", () => {
    const result = selectLiveOptions(
      [
        quote("usd", { currency: "USD" }),
        quote("none", { shippingCents: null }),
        quote("no-items", { itemsCents: null }),
        quote("half", { shippingCents: 10.5 }),
      ],
      ONE_LINE,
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
  provider: PodProvider = createFakePodProvider(),
  timeoutMs = 50,
  extra: Partial<ShippingQuoteDeps> = {},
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
    ...extra,
  };
  return { deps, calls, quoteSpy };
};

const request = {
  tokenHash: "\\x" + "11".repeat(32),
  input: {
    country: "PT",
    firstName: "Ana",
    lastName: "Silva",
    postalCode: "1000-001",
    city: "Lisboa",
    line1: "Rua A 1",
  },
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
      shipTo: {
        country: "PT",
        firstName: "Ana",
        lastName: "Silva",
        postalCode: "1000-001",
        city: "Lisboa",
        addressLine1: "Rua A 1",
      },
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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const gelatoMethod = (overrides: Record<string, unknown> = {}) => ({
  shipmentMethodUid: "gelato-standard",
  price: 5,
  currency: "EUR",
  minDeliveryDays: 2,
  maxDeliveryDays: 5,
  ...overrides,
});

const gelatoGroup = (overrides: Record<string, unknown> = {}) => ({
  id: "gelato-quote-1",
  itemReferenceIds: ["item-1"],
  products: [
    { itemReferenceId: "item-1", productUid: "fake-frame-30x40", price: 24, currency: "EUR" },
  ],
  shipmentMethods: [gelatoMethod()],
  ...overrides,
});

const gelatoHarness = (
  body: unknown,
  status = 200,
  lines?: ReturnType<typeof context>["lines"],
) => {
  const fetchImpl = vi.fn<GelatoFetch>(async () => json(body, status));
  const provider = createGelatoPodProvider({
    apiKey: "test-key",
    fetch: fetchImpl,
    now: () => new Date(0),
  });
  const built = harness(
    {
      context: context(lines),
      record: stored([{ method: "gelato-standard", shippingCents: 500 }]),
    },
    provider,
    50,
    { allowUnconfirmed: true },
  );
  return { ...built, fetchImpl };
};

const unavailableWith = (reason: ShippingUnavailableReason) => ({
  ok: true,
  quote: { status: ShippingQuoteStatus.Unavailable, reason },
});

const recordCall = (calls: { name: string }[]) =>
  calls.some((call) => call.name === ServiceRpc.ShopLiveQuoteRecord);

describe("runShippingQuote with the Gelato provider and an injected fetch", () => {
  it("sends the server cart quantities and records the mapped integer cents", async () => {
    const lines = [{ variantId: VARIANT_A, quantity: 2, productUid: "fake-frame-30x40" }];
    const { deps, calls, fetchImpl } = gelatoHarness(
      { quotes: [gelatoGroup({ products: [{ itemReferenceId: "item-1", price: 48 }] })] },
      200,
      lines,
    );
    await runShippingQuote(deps, request);
    const sent = JSON.parse(String(fetchImpl.mock.calls[0]?.[1].body)) as {
      products: unknown[];
      currency: string;
      recipient: { country: string };
    };
    expect(sent.products).toEqual([
      { itemReferenceId: "item-1", productUid: "fake-frame-30x40", quantity: 2 },
    ]);
    expect(sent.currency).toBe("EUR");
    expect(sent.recipient.country).toBe("PT");
    const record = calls.find((call) => call.name === ServiceRpc.ShopLiveQuoteRecord);
    expect(record?.args).toMatchObject({
      p_options: [
        {
          method: "gelato-standard",
          shippingCents: 500,
          itemsCents: 4800,
          lineItems: [{ variantId: VARIANT_A, itemsCents: 4800 }],
        },
      ],
    });
  });

  it("takes the products price as the line total, not as a unit price", async () => {
    const lines = [{ variantId: VARIANT_A, quantity: 2, productUid: "fake-frame-30x40" }];
    const { deps, calls } = gelatoHarness(
      { quotes: [gelatoGroup({ products: [{ itemReferenceId: "item-1", price: 24 }] })] },
      200,
      lines,
    );
    await runShippingQuote(deps, request);
    const record = calls.find((call) => call.name === ServiceRpc.ShopLiveQuoteRecord);
    expect(record?.args).toMatchObject({
      p_options: [{ itemsCents: 2400, lineItems: [{ variantId: VARIANT_A, itemsCents: 2400 }] }],
    });
  });

  it("sends one line item per cart line, matched by item reference", async () => {
    const lines = [
      { variantId: VARIANT_A, quantity: 1, productUid: "fake-frame-30x40" },
      { variantId: VARIANT_B, quantity: 2, productUid: "fake-frame-30x40" },
    ];
    const { deps, calls } = gelatoHarness(
      {
        quotes: [
          gelatoGroup({
            itemReferenceIds: ["item-1", "item-2"],
            products: [
              { itemReferenceId: "item-2", price: 15 },
              { itemReferenceId: "item-1", price: 7.78 },
            ],
          }),
        ],
      },
      200,
      lines,
    );
    await runShippingQuote(deps, request);
    const record = calls.find((call) => call.name === ServiceRpc.ShopLiveQuoteRecord);
    expect(record?.args).toMatchObject({
      p_options: [
        {
          itemsCents: 2278,
          lineItems: [
            { variantId: VARIANT_A, itemsCents: 778 },
            { variantId: VARIANT_B, itemsCents: 1500 },
          ],
        },
      ],
    });
  });

  it("offers nothing when the provider does not price each cart line", async () => {
    const { deps, calls } = gelatoHarness({
      quotes: [gelatoGroup({ products: [{ price: 24 }] })],
    });
    expect(await runShippingQuote(deps, request)).toEqual(
      unavailableWith(ShippingUnavailableReason.NoSingleQuote),
    );
    expect(recordCall(calls)).toBe(false);
  });

  it("sends the Gelato quote to be recorded now that the quote contract is confirmed", async () => {
    const { deps, calls } = gelatoHarness({ quotes: [gelatoGroup()] });
    await runShippingQuote({ ...deps, allowUnconfirmed: false }, request);
    expect(recordCall(calls)).toBe(true);
  });

  it("reports unavailable and logs only code and status when the country-only recipient is rejected", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { deps, calls } = gelatoHarness({ message: "recipient.firstName is required" }, 422);
    const outcome = await runShippingQuote(deps, request);
    expect(outcome).toEqual(unavailableWith(ShippingUnavailableReason.Provider));
    expect(recordCall(calls)).toBe(false);
    const output = JSON.stringify(logged.mock.calls);
    expect(output).toContain("invalid_request:422");
    expect(output).not.toContain("1000-001");
    expect(output).not.toContain("Lisboa");
    logged.mockRestore();
  });

  it("rejects a response without itemReferenceIds", async () => {
    const { deps, calls } = gelatoHarness({
      quotes: [gelatoGroup({ itemReferenceIds: undefined })],
    });
    expect(await runShippingQuote(deps, request)).toEqual(
      unavailableWith(ShippingUnavailableReason.NoSingleQuote),
    );
    expect(recordCall(calls)).toBe(false);
  });

  it("rejects a partial quote when the other group has no usable method uid", async () => {
    const lines = [
      { variantId: VARIANT_A, quantity: 1, productUid: "fake-frame-30x40" },
      { variantId: VARIANT_B, quantity: 1, productUid: "fake-poster-50x70" },
    ];
    const { deps, calls } = gelatoHarness(
      {
        quotes: [
          gelatoGroup(),
          gelatoGroup({
            id: "gelato-quote-2",
            itemReferenceIds: ["item-2"],
            shipmentMethods: [gelatoMethod({ shipmentMethodUid: undefined })],
          }),
        ],
      },
      200,
      lines,
    );
    expect(await runShippingQuote(deps, request)).toEqual(
      unavailableWith(ShippingUnavailableReason.NoSingleQuote),
    );
    expect(recordCall(calls)).toBe(false);
  });

  it("rejects a USD method returned for an EUR request", async () => {
    const { deps, calls } = gelatoHarness({
      quotes: [gelatoGroup({ shipmentMethods: [gelatoMethod({ currency: "USD" })] })],
    });
    expect(await runShippingQuote(deps, request)).toEqual(
      unavailableWith(ShippingUnavailableReason.Provider),
    );
    expect(recordCall(calls)).toBe(false);
  });
});

describe("runShippingQuote reuse of recent quotes", () => {
  const countingProvider = () => {
    const base = createFakePodProvider();
    const quoteMock = vi.fn((input: PodQuoteInput) => base.quote(input));
    return { provider: { ...base, quote: quoteMock } satisfies PodProvider, quoteMock };
  };
  const responses = {
    context: context(),
    record: stored([{ method: "fake-standard", shippingCents: 500, etaMin: 5, etaMax: 8 }]),
  };

  it("calls the provider once for the same cart, country and postal code", async () => {
    let clock = 0;
    const cache = createShippingQuoteCache({ ttlMs: 60_000, maxEntries: 10, now: () => clock });
    const { provider, quoteMock } = countingProvider();
    const { deps } = harness(responses, provider, 50, { cache });
    await runShippingQuote(deps, request);
    clock += 30_000;
    await runShippingQuote(deps, request);
    expect(quoteMock).toHaveBeenCalledTimes(1);
  });

  it("calls the provider again after the time to live", async () => {
    let clock = 0;
    const cache = createShippingQuoteCache({ ttlMs: 60_000, maxEntries: 10, now: () => clock });
    const { provider, quoteMock } = countingProvider();
    const { deps } = harness(responses, provider, 50, { cache });
    await runShippingQuote(deps, request);
    clock += 60_001;
    await runShippingQuote(deps, request);
    expect(quoteMock).toHaveBeenCalledTimes(2);
  });

  it("shares one provider call between concurrent identical requests", async () => {
    const cache = createShippingQuoteCache({ ttlMs: 60_000, maxEntries: 10 });
    const { provider, quoteMock } = countingProvider();
    const { deps } = harness(responses, provider, 50, { cache });
    const results = await Promise.all([
      runShippingQuote(deps, request),
      runShippingQuote(deps, request),
      runShippingQuote(deps, request),
    ]);
    expect(quoteMock).toHaveBeenCalledTimes(1);
    expect(results.every((result) => result.ok)).toBe(true);
  });

  it("never serves a quote across another cart, postal code or country", async () => {
    const cache = createShippingQuoteCache({ ttlMs: 60_000, maxEntries: 10 });
    const { provider, quoteMock } = countingProvider();
    const first = harness(responses, provider, 50, { cache });
    const otherCart = harness(
      { ...responses, context: { ...context(), cartHash: "hash-2" } },
      provider,
      50,
      { cache },
    );
    await runShippingQuote(first.deps, request);
    await runShippingQuote(otherCart.deps, request);
    await runShippingQuote(first.deps, {
      ...request,
      input: { ...request.input, postalCode: "4000-001" },
    });
    expect(quoteMock).toHaveBeenCalledTimes(3);
  });

  it("does not cache a failure", async () => {
    const cache = createShippingQuoteCache({ ttlMs: 60_000, maxEntries: 10 });
    const base = createFakePodProvider();
    let calls = 0;
    const flaky: PodProvider = {
      ...base,
      quote: async (input) => {
        calls += 1;
        if (calls === 1) throw new Error("boom");
        return base.quote(input);
      },
    };
    const { deps } = harness(responses, flaky, 50, { cache });
    expect(await runShippingQuote(deps, request)).toEqual(
      unavailableWith(ShippingUnavailableReason.Provider),
    );
    expect(await runShippingQuote(deps, request)).toMatchObject({ ok: true });
    expect(calls).toBe(2);
  });

  it("still records a snapshot for each caller of a reused quote", async () => {
    const cache = createShippingQuoteCache({ ttlMs: 60_000, maxEntries: 10 });
    const { provider } = countingProvider();
    const { deps, calls } = harness(responses, provider, 50, { cache });
    await runShippingQuote(deps, request);
    await runShippingQuote(deps, request);
    expect(calls.filter((call) => call.name === ServiceRpc.ShopLiveQuoteRecord)).toHaveLength(2);
  });
});

describe("createShippingQuoteCache", () => {
  it("evicts the oldest entries beyond the size cap", async () => {
    const cache = createShippingQuoteCache({ ttlMs: 60_000, maxEntries: 2 });
    const fetchQuotes = vi.fn(async () => [] as PodQuote[]);
    await cache.load("a", fetchQuotes);
    await cache.load("b", fetchQuotes);
    await cache.load("c", fetchQuotes);
    await cache.load("a", fetchQuotes);
    expect(fetchQuotes).toHaveBeenCalledTimes(4);
  });
});
