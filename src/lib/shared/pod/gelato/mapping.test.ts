import { describe, expect, it, vi } from "vitest";
import { PodErrorCode } from "@/lib/shared/pod/errors";
import {
  createGelatoPodProvider,
  type GelatoFetch,
} from "@/lib/shared/pod/gelato/gelato-provider.server";
import { buildQuoteRequest, mapProduct, toCents } from "@/lib/shared/pod/gelato/mapping";

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

const quoteInput = {
  items: [{ productUid: "uid-1", quantity: 1 }],
  shipTo: { country: "PT" },
  currency: "EUR",
};

const method = (price: number, extra: object = {}) => ({
  shipmentMethodUid: "m",
  price,
  currency: "EUR",
  ...extra,
});

const quoteWith = (methods: unknown[], products?: unknown[], id?: string) =>
  json({ quotes: [{ id, products, shipmentMethods: methods }] });

const build = (fetchImpl: GelatoFetch, now = () => new Date(0)) =>
  createGelatoPodProvider({ apiKey: "k", fetch: fetchImpl, now });

describe("gelato mapping", () => {
  it.each([
    [1.005, 101],
    [0.1 + 0.2, 30],
    [19.99, 1999],
    [0, 0],
  ])("converts %d to %d cents", (price, cents) => {
    expect(toCents(price)).toBe(cents);
  });

  it("builds the quote request body", () => {
    expect(buildQuoteRequest(quoteInput)).toMatchObject({
      currency: "EUR",
      recipient: { country: "PT" },
      products: [{ itemReferenceId: "item-1", productUid: "uid-1", quantity: 1 }],
    });
  });

  it("sends the full recipient when the address is known", () => {
    const body = buildQuoteRequest({
      ...quoteInput,
      shipTo: {
        firstName: "Ana Maria",
        lastName: "Silva",
        email: "ana@example.com",
        country: "PT",
        postalCode: "1000-001",
        city: "Lisboa",
        addressLine1: "Rua 1",
      },
    });
    expect(body.recipient).toEqual({
      firstName: "Ana Maria",
      lastName: "Silva",
      email: "ana@example.com",
      country: "PT",
      postCode: "1000-001",
      city: "Lisboa",
      addressLine1: "Rua 1",
    });
  });

  it("keeps the country-level recipient while full recipient is unconfirmed", () => {
    expect(buildQuoteRequest(quoteInput).recipient).toEqual({ country: "PT" });
  });

  it("rejects negative and null prices", async () => {
    await expect(
      build(async () => quoteWith([method(-1)])).quote(quoteInput),
    ).rejects.toMatchObject({ code: PodErrorCode.UnexpectedResponse });
    await expect(
      build(async () => quoteWith([method(0, { price: null })])).quote(quoteInput),
    ).rejects.toMatchObject({ code: PodErrorCode.UnexpectedResponse });
  });

  it("fails closed for currencies outside the two-decimal allowlist", async () => {
    const fetchImpl = vi.fn<GelatoFetch>(async () => quoteWith([method(1)]));
    await expect(build(fetchImpl).quote({ ...quoteInput, currency: "JPY" })).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
      retryable: false,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fails closed when the returned currency differs from the requested one", async () => {
    await expect(
      build(async () => quoteWith([method(1, { currency: "USD" })])).quote(quoteInput),
    ).rejects.toMatchObject({ code: PodErrorCode.UnexpectedResponse });
  });

  it("discards methods without uid and counts them", async () => {
    const quotes = await build(async () =>
      quoteWith([method(1), { price: 2, currency: "EUR" }], undefined, "q9"),
    ).quote(quoteInput);
    expect(quotes).toHaveLength(1);
    expect(quotes[0]?.details).toMatchObject({ discardedWithoutUid: 1 });
    expect(quotes[0]?.quoteRef).toBe("q9");
  });

  it("separates items from shipping when products come back", async () => {
    const quotes = await build(async () =>
      quoteWith([method(5)], [{ price: 10.1 }, { price: 4.2 }]),
    ).quote(quoteInput);
    expect(quotes[0]).toMatchObject({ itemsCents: 1430, shippingCents: 500, priceCents: 1930 });
  });

  it("keeps the group index across quote groups", async () => {
    const quotes = await build(async () =>
      json({ quotes: [{ shipmentMethods: [method(1)] }, { shipmentMethods: [method(2)] }] }),
    ).quote(quoteInput);
    expect(quotes.map((quote) => quote.groupIndex)).toEqual([0, 1]);
  });

  it("computes validUntil from the time captured before the call", async () => {
    let calls = 0;
    const quotes = await build(
      async () => quoteWith([method(1)]),
      () => new Date(calls++ * 60_000),
    ).quote(quoteInput);
    expect(quotes[0]?.validUntil).toBe("1970-01-31T00:00:00.000Z");
  });
});

describe("gelato product mapping", () => {
  it("keeps only millimetre dimensions and normalized countries", () => {
    const mapped = mapProduct({
      productUid: "u",
      title: "T",
      dimensions: {
        Width: { value: 10, measureUnit: "mm" },
        Height: { value: 5, measureUnit: "in" },
      },
      supportedCountries: [" pt ", "BR", "BR", "bad"],
    });
    expect(mapped.dimensionsMm).toEqual({ widthMm: 10, heightMm: null });
    expect(mapped.supportedCountries).toEqual(["BR", "PT"]);
    expect(mapped.title).toBe("T");
  });

  it("omits fields the response did not carry", () => {
    const mapped = mapProduct({ productUid: "u" });
    expect(Object.keys(mapped).sort()).toEqual(["details", "productUid", "title"]);
  });
});
