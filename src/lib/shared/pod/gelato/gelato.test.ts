import { describe, expect, it, vi } from "vitest";
import { PodErrorCode } from "@/lib/shared/pod/errors";
import { GELATO_API_KEY_HEADER } from "@/lib/shared/pod/gelato/endpoints";
import {
  createGelatoPodProvider,
  type GelatoFetch,
} from "@/lib/shared/pod/gelato/gelato-provider.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const build = (fetchImpl: GelatoFetch) =>
  createGelatoPodProvider({ apiKey: "test-key", fetch: fetchImpl, now: () => new Date(0) });

const quoteInput = {
  items: [{ productUid: "uid-1", quantity: 1 }],
  shipTo: { country: "PT" },
  currency: "EUR",
};

describe("gelato adapter", () => {
  it("maps a quote to integer cents, currency and lead time", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () =>
      json({
        quotes: [
          {
            shipmentMethods: [
              {
                shipmentMethodUid: "m1",
                price: 12.35,
                currency: "eur",
                minDeliveryDays: 3,
                maxDeliveryDays: 5,
                extra: true,
              },
            ],
          },
        ],
      }),
    );
    const quotes = await build(fetchImpl).quote(quoteInput);
    expect(quotes).toHaveLength(1);
    expect(quotes[0]).toMatchObject({
      shipmentMethodUid: "m1",
      quoteRef: null,
      groupIndex: 0,
      itemsCents: null,
      shippingCents: null,
      priceCents: 1235,
      currency: "EUR",
      minDeliveryDays: 3,
      maxDeliveryDays: 5,
      validUntil: "1970-01-31T00:00:00.000Z",
    });
    const init = fetchImpl.mock.calls[0]?.[1];
    expect((init?.headers as Record<string, string>)[GELATO_API_KEY_HEADER]).toBe("test-key");
  });

  it("maps a product keeping the rest unknown", async () => {
    const provider = build(async () => json({ productUid: "uid-1", title: "T", x: 1 }));
    expect(await provider.getProduct("uid-1")).toMatchObject({ productUid: "uid-1", title: "T" });
  });

  it("parses a full product response into typed fields", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () =>
      json({
        productUid: "uid-1",
        attributes: { Orientation: "hor", PaperFormat: "A4", Weird: 3 },
        weight: { value: 10, measureUnit: "grams" },
        dimensions: {
          Width: { value: 297, measureUnit: "mm" },
          Height: { value: 210, measureUnit: "mm" },
          Thickness: { value: 0.1, measureUnit: "mm" },
        },
        supportedCountries: ["pt", "PT", "BR", "XXX"],
        notSupportedCountries: ["US"],
        isStockable: false,
        isPrintable: true,
      }),
    );
    const product = await build(fetchImpl).getProduct("uid-1");
    expect(product).toMatchObject({
      productUid: "uid-1",
      title: null,
      orientation: "hor",
      attributes: { Orientation: "hor", PaperFormat: "A4" },
      dimensionsMm: { widthMm: 297, heightMm: 210 },
      supportedCountries: ["BR", "PT"],
      notSupportedCountries: ["US"],
      isStockable: false,
    });
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("https://product.gelatoapis.com/v3/products/uid-1");
  });

  it("tolerates a product response with missing or malformed optional fields", async () => {
    const minimal = await build(async () => json({ productUid: "uid-1" })).getProduct("uid-1");
    expect(minimal).toMatchObject({ productUid: "uid-1", title: null });
    expect(minimal.supportedCountries).toBeUndefined();
    expect(minimal.dimensionsMm).toBeUndefined();
    expect(minimal.isStockable).toBeUndefined();

    const malformed = await build(async () =>
      json({
        productUid: "uid-1",
        attributes: "x",
        dimensions: [1, 2],
        supportedCountries: "PT",
        notSupportedCountries: [1],
        isStockable: "yes",
      }),
    ).getProduct("uid-1");
    expect(malformed.attributes).toBeUndefined();
    expect(malformed.dimensionsMm).toBeUndefined();
    expect(malformed.supportedCountries).toBeUndefined();
    expect(malformed.notSupportedCountries).toBeUndefined();
    expect(malformed.isStockable).toBeUndefined();
  });

  it("keeps width and height when another dimension entry is malformed", async () => {
    const product = await build(async () =>
      json({
        productUid: "uid-1",
        dimensions: {
          Width: { value: 100, measureUnit: "mm" },
          Height: { value: 200, measureUnit: "mm" },
          Weight: { value: null, measureUnit: "g" },
        },
      }),
    ).getProduct("uid-1");
    expect(product.dimensionsMm).toEqual({ widthMm: 100, heightMm: 200 });
  });

  it("posts the filters to the catalog search and skips malformed products", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () =>
      json({
        products: [
          { productUid: "uid-1", attributes: { PaperFormat: "A4" } },
          { nothing: true },
          "x",
          { productUid: "uid-2", supportedCountries: "PT" },
        ],
        hits: {},
      }),
    );
    const found = await build(fetchImpl).searchProducts?.({
      catalogUid: "posters",
      attributeFilters: { PaperFormat: ["A4"] },
      limit: 5,
    });
    expect(found?.map((item) => item.productUid)).toEqual(["uid-1", "uid-2"]);
    expect(found?.[1]?.supportedCountries).toBeUndefined();
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://product.gelatoapis.com/v3/catalogs/posters/products:search");
    expect(JSON.parse(String(init?.body))).toEqual({
      attributeFilters: { PaperFormat: ["A4"] },
      limit: 5,
      offset: 0,
    });
  });

  it("types a malformed catalog search response and a missing catalog", async () => {
    const input = { catalogUid: "posters", attributeFilters: {} };
    await expect(
      build(async () => json({ nothing: true })).searchProducts?.(input),
    ).rejects.toMatchObject({ code: PodErrorCode.UnexpectedResponse });
    await expect(build(async () => json({}, 404)).searchProducts?.(input)).rejects.toMatchObject({
      code: PodErrorCode.NotFound,
    });
  });

  it("parses region availability, mapping statuses and skipping malformed entries", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () =>
      json({
        productsAvailability: [
          {
            productUid: "uid-1",
            availability: [
              { stockRegionUid: "EU", status: "in-stock", replenishmentDate: null },
              {
                stockRegionUid: "SA",
                status: "out-of-stock-replenishable",
                replenishmentDate: "2026-12-20",
              },
              { stockRegionUid: "AS", status: "something-new" },
              { status: "in-stock" },
            ],
          },
          { nothing: true },
        ],
      }),
    );
    const result = await build(fetchImpl).getRegionAvailability?.(["uid-1", "uid-1"]);
    expect(result).toEqual([
      {
        productUid: "uid-1",
        regions: [
          { regionUid: "EU", status: "in_stock", replenishmentDate: null },
          {
            regionUid: "SA",
            status: "out_of_stock_replenishable",
            replenishmentDate: "2026-12-20",
          },
          { regionUid: "AS", status: "unknown", replenishmentDate: null },
        ],
      },
    ]);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://product.gelatoapis.com/v3/stock/region-availability");
    expect(JSON.parse(String(init?.body))).toEqual({ products: ["uid-1"] });
  });

  it("rejects an availability request outside 1 to 250 products and malformed bodies", async () => {
    const provider = build(async () => json({ nothing: true }));
    await expect(provider.getRegionAvailability?.([])).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    const tooMany = Array.from({ length: 251 }, (_, index) => `uid-${index}`);
    await expect(provider.getRegionAvailability?.(tooMany)).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    await expect(provider.getRegionAvailability?.(["uid-1"])).rejects.toMatchObject({
      code: PodErrorCode.UnexpectedResponse,
    });
  });

  it("types a 404 product as not_found without retrying", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json({ message: "x" }, 404));
    await expect(build(fetchImpl).getProduct("nope")).rejects.toMatchObject({
      code: PodErrorCode.NotFound,
      retryable: false,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each([
    [400, PodErrorCode.InvalidRequest, false],
    [401, PodErrorCode.Auth, false],
    [404, PodErrorCode.NotFound, false],
    [429, PodErrorCode.RateLimited, true],
    [500, PodErrorCode.Unavailable, true],
    [503, PodErrorCode.Unavailable, true],
  ])("types HTTP %i", async (status, code, retryable) => {
    const provider = build(async () => json({ message: "x" }, status));
    await expect(provider.quote(quoteInput)).rejects.toMatchObject({ code, retryable, status });
  });

  it("types malformed shapes and non-JSON bodies", async () => {
    const unexpected = { code: PodErrorCode.UnexpectedResponse, retryable: false };
    await expect(
      build(async () => json({ quotes: [{ shipmentMethods: [{ price: "1" }] }] })).quote(
        quoteInput,
      ),
    ).rejects.toMatchObject(unexpected);
    await expect(
      build(async () => json({ nothing: true })).getProduct("uid-1"),
    ).rejects.toMatchObject(unexpected);
    await expect(
      build(async () => new Response("<html>", { status: 200 })).quote(quoteInput),
    ).rejects.toMatchObject(unexpected);
  });

  it("types network failure and timeout without leaking the key", async () => {
    const network = await build(async () => {
      throw new TypeError("fetch failed test-key");
    })
      .quote(quoteInput)
      .catch((e: unknown) => e);
    expect(network).toMatchObject({ code: PodErrorCode.Network, retryable: true });
    expect((network as Error).message).not.toContain("test-key");

    const slow = createGelatoPodProvider({
      apiKey: "test-key",
      timeoutMs: 5,
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("a", "AbortError")));
        }),
    });
    await expect(slow.quote(quoteInput)).rejects.toMatchObject({
      code: PodErrorCode.Timeout,
      retryable: true,
    });
  });
});

const orderInput = {
  referenceId: "MP-1001-R2",
  customerReferenceId: "cust-1",
  currency: "EUR",
  shipmentMethodUid: "m1",
  recipient: {
    name: "Ana Silva",
    email: "ana@example.com",
    country: "PT",
    postalCode: "1000-001",
    city: "Lisboa",
    addressLine1: "Rua A 1",
  },
  items: [
    {
      itemReferenceId: "MP-1001-R2-1",
      productUid: "uid-1",
      quantity: 1,
      files: [{ type: "default", url: "https://files.example.com/a.pdf" }],
    },
  ],
};

const orderBody = { id: "g-1", orderReferenceId: "MP-1001-R2", fulfillmentStatus: "passed" };

describe("gelato order writes", () => {
  it("creates an order with the deterministic reference and no retry", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json(orderBody));
    const result = await build(fetchImpl).createOrder(orderInput);
    expect(result).toMatchObject({
      kind: "created",
      order: { externalId: "g-1", referenceId: "MP-1001-R2", status: "passed" },
    });
    const sent = JSON.parse(String(fetchImpl.mock.calls[0]?.[1].body));
    expect(sent.orderReferenceId).toBe("MP-1001-R2");
    expect(sent.orderType).toBe("order");
  });

  it.each([
    ["5xx", () => json({}, 503)],
    [
      "network",
      () => {
        throw new TypeError("down");
      },
    ],
    ["malformed", () => json({ nope: true })],
    ["429", () => json({}, 429)],
  ])("returns unknown outcome on %s without resending", async (_name, respond) => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => respond());
    const result = await build(fetchImpl).createOrder(orderInput);
    expect(result.kind).toBe("unknown_outcome");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each([409, 422])("returns unknown outcome on %i, never a definite failure", async (status) => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json({}, status));
    const result = await build(fetchImpl).createOrder(orderInput);
    expect(result).toMatchObject({ kind: "unknown_outcome", referenceId: "MP-1001-R2" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("throws on definite client errors and invalid input", async () => {
    const provider = build(async () => json({}, 400));
    await expect(provider.createOrder(orderInput)).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    await expect(provider.createOrder({ ...orderInput, items: [] })).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    await expect(
      provider.createOrder({ ...orderInput, referenceId: "bad ref" }),
    ).rejects.toMatchObject({ code: PodErrorCode.InvalidRequest });
  });

  it("finds by reference and maps the order", async () => {
    const found = build(async () => json({ orders: [orderBody] }));
    const lookup = await found.findOrderByReference("MP-1001-R2");
    expect(lookup).toMatchObject({ kind: "found", order: { externalId: "g-1" } });
  });

  it("reports none only for an empty search and stays inconclusive for unrelated orders", async () => {
    const empty = build(async () => json({ orders: [] }));
    expect(await empty.findOrderByReference("MP-1001-R2")).toMatchObject({
      kind: "none_confirmed",
    });
    const unrelated = build(async () =>
      json({ orders: [{ ...orderBody, id: "g-9", orderReferenceId: "MP-OTHER" }] }),
    );
    expect(await unrelated.findOrderByReference("MP-1001-R2")).toMatchObject({
      kind: "inconclusive",
    });
  });

  it("sends the reference filter and limit in the search body", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json({ orders: [orderBody] }));
    await build(fetchImpl).findOrderByReference("MP-1001-R2");
    const [url, init] = fetchImpl.mock.calls[0] ?? ["", {}];
    expect(url).toBe("https://order.gelatoapis.com/v4/orders:search");
    expect(JSON.parse(String(init.body))).toEqual({
      orderReferenceIds: ["MP-1001-R2"],
      limit: 2,
    });
  });

  it("raises a typed multiple_orders error for split orders", async () => {
    const dup = build(async () => json({ orders: [orderBody, { ...orderBody, id: "g-2" }] }));
    await expect(dup.findOrderByReference("MP-1001-R2")).rejects.toMatchObject({
      code: PodErrorCode.MultipleOrders,
      retryable: false,
    });
  });

  it("surfaces rate limits on search so the caller stops", async () => {
    const limited = createGelatoPodProvider({
      apiKey: "test-key",
      fetch: async () => json({}, 429),
      now: () => new Date(0),
      sleep: async () => undefined,
    });
    await expect(limited.findOrderByReference("MP-1001-R2")).rejects.toMatchObject({
      code: PodErrorCode.RateLimited,
    });
  });

  it("keeps the timeout armed until the body is read", async () => {
    const stalled = createGelatoPodProvider({
      apiKey: "k",
      timeoutMs: 5,
      fetch: async (_url, init) =>
        ({
          ok: true,
          status: 200,
          text: () =>
            new Promise<string>((_resolve, reject) => {
              init.signal?.addEventListener("abort", () =>
                reject(new DOMException("a", "AbortError")),
              );
            }),
        }) as Response,
    });
    await expect(stalled.createOrder(orderInput)).resolves.toMatchObject({
      kind: "unknown_outcome",
      reason: PodErrorCode.Timeout,
    });
  });

  it("marks country-level quote prices unconfirmed and full-recipient quotes confirmed", async () => {
    const body = {
      quotes: [{ shipmentMethods: [{ shipmentMethodUid: "m1", price: 1, currency: "EUR" }] }],
    };
    const [country] = await build(async () => json(body)).quote(quoteInput);
    expect(country).toMatchObject({
      confidence: "unconfirmed",
      unconfirmedReasons: ["quote_country_level_recipient"],
    });
    const [full] = await build(async () => json(body)).quote({
      ...quoteInput,
      shipTo: {
        country: "PT",
        firstName: "Ana",
        lastName: "Silva",
        email: "a@b.c",
        postalCode: "1000-001",
        city: "Lisboa",
        addressLine1: "Rua A 1",
      },
    });
    expect(full).toMatchObject({ confidence: "confirmed", unconfirmedReasons: [] });
  });

  it("quotes on the v4 path", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json({ quotes: [] }));
    await build(fetchImpl).quote(quoteInput);
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("https://order.gelatoapis.com/v4/orders:quote");
  });

  it("retries idempotent reads on 5xx but gives up after the bound", async () => {
    const calls = vi.fn<GelatoFetch>();
    calls.mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json(orderBody));
    const provider = createGelatoPodProvider({
      apiKey: "k",
      fetch: calls,
      sleep: async () => undefined,
    });
    expect((await provider.getOrder("g-1")).status).toBe("passed");
    expect(calls).toHaveBeenCalledTimes(2);
    const failing = vi.fn<GelatoFetch>(async () => json({}, 503));
    const bounded = createGelatoPodProvider({
      apiKey: "k",
      fetch: failing,
      sleep: async () => undefined,
    });
    await expect(bounded.getOrder("g-1")).rejects.toMatchObject({
      code: PodErrorCode.Unavailable,
    });
    expect(failing).toHaveBeenCalledTimes(3);
  });

  it("cancels then reads the resulting status, tolerating an empty body", async () => {
    const calls = vi.fn<GelatoFetch>();
    calls
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ ...orderBody, fulfillmentStatus: "canceled" }));
    const order = await build(calls).cancelOrder("g-1");
    expect(order.status).toBe("canceled");
    expect(String(calls.mock.calls[0]?.[0])).toContain("g-1:cancel");
  });

  it("cancel does not retry the POST and treats an already canceled order as success", async () => {
    const calls = vi.fn<GelatoFetch>();
    calls
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValueOnce(json({ ...orderBody, fulfillmentStatus: "canceled" }));
    const order = await build(calls).cancelOrder("g-1");
    expect(order.status).toBe("canceled");
    expect(calls).toHaveBeenCalledTimes(2);
    expect(calls.mock.calls[0]?.[1].method).toBe("POST");
    expect(calls.mock.calls[1]?.[1].method).toBe("GET");
  });

  it("cancel rethrows the original error when the order is not canceled", async () => {
    const calls = vi.fn<GelatoFetch>();
    calls.mockResolvedValueOnce(json({}, 409)).mockResolvedValueOnce(json(orderBody));
    await expect(build(calls).cancelOrder("g-1")).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
  });

  it("rejects non-https files and invalid item references before sending", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json(orderBody));
    const provider = build(fetchImpl);
    const item = {
      itemReferenceId: "MP-1001-R2-1",
      productUid: "uid-1",
      quantity: 1,
      files: [{ type: "default", url: "https://x.example.com/a.pdf" }],
    };
    const http = { ...item, files: [{ type: "default", url: "http://x.example.com/a.pdf" }] };
    await expect(provider.createOrder({ ...orderInput, items: [http] })).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    const badRef = { ...item, itemReferenceId: "bad ref" };
    await expect(provider.createOrder({ ...orderInput, items: [badRef] })).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("splits the recipient name into first and last", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => json(orderBody));
    await build(fetchImpl).createOrder(orderInput);
    const sent = JSON.parse(String(fetchImpl.mock.calls[0]?.[1].body));
    expect(sent.shippingAddress).toMatchObject({ firstName: "Ana", lastName: "Silva" });
  });

  it("stops read retries once the total deadline is exceeded", async () => {
    let clock = 0;
    const failing = vi.fn<GelatoFetch>(async () => json({}, 503));
    const provider = createGelatoPodProvider({
      apiKey: "k",
      fetch: failing,
      now: () => new Date(clock),
      sleep: async () => {
        clock += 20_000;
      },
    });
    await expect(provider.getOrder("g-1")).rejects.toMatchObject({
      code: PodErrorCode.Unavailable,
    });
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it("maps unknown statuses to unknown", async () => {
    const provider = build(async () =>
      json({ ...orderBody, fulfillmentStatus: "brand_new_status" }),
    );
    expect((await provider.getOrder("g-1")).status).toBe("unknown");
  });
});
