import { describe, expect, it } from "vitest";
import { FAKE_PILOT_COUNTRY, createFakePodProvider } from "@/lib/shared/pod/fake";
import { PodErrorCode, isPodError } from "@/lib/shared/pod/errors";

const input = {
  items: [{ productUid: "fake-frame-30x40", quantity: 2 }],
  shipTo: { country: FAKE_PILOT_COUNTRY },
  currency: "EUR",
};

describe("fake pod provider", () => {
  it("quotes the pilot destination with price, currency and lead time", async () => {
    const quotes = await createFakePodProvider().quote(input);
    expect(quotes[0]).toMatchObject({
      priceCents: 2 * 2400 + 500,
      currency: "EUR",
      minDeliveryDays: 5,
      maxDeliveryDays: 8,
      validUntil: "1970-01-01T00:15:00.000Z",
    });
    expect(Number.isInteger(quotes[1]?.priceCents)).toBe(true);
  });

  it("quotes as confirmed with no unconfirmed reasons", async () => {
    const [first] = await createFakePodProvider().quote(input);
    expect(first).toMatchObject({ confidence: "confirmed", unconfirmedReasons: [] });
  });

  it("is deterministic", async () => {
    const provider = createFakePodProvider();
    expect(await provider.quote(input)).toEqual(await provider.quote(input));
  });

  it("lists destinations and returns products", async () => {
    const provider = createFakePodProvider();
    expect(await provider.listDestinations?.("fake-poster-50x70")).toEqual(["PT"]);
    expect((await provider.getProduct("fake-poster-50x70")).title).toBe("Poster 50x70");
  });

  it("returns typed product fields", async () => {
    const product = await createFakePodProvider().getProduct("fake-poster-50x70");
    expect(product).toMatchObject({
      dimensionsMm: { widthMm: 500, heightMm: 700 },
      supportedCountries: ["PT"],
      notSupportedCountries: ["BR", "US"],
      isStockable: false,
    });
  });

  it("rejects unknown product and uncovered destination", async () => {
    const provider = createFakePodProvider();
    await expect(provider.getProduct("nope")).rejects.toMatchObject({
      code: PodErrorCode.NotFound,
    });
    await expect(provider.quote({ ...input, shipTo: { country: "JP" } })).rejects.toMatchObject({
      code: PodErrorCode.InvalidRequest,
      retryable: false,
    });
  });

  it.each([
    ["client_error", PodErrorCode.InvalidRequest, false],
    ["server_error", PodErrorCode.Unavailable, true],
    ["timeout", PodErrorCode.Timeout, true],
    ["malformed", PodErrorCode.UnexpectedResponse, false],
  ] as const)("simulates %s", async (failure, code, retryable) => {
    const error = await createFakePodProvider({ failure })
      .quote(input)
      .catch((e: unknown) => e);
    expect(isPodError(error)).toBe(true);
    expect(error).toMatchObject({ code, retryable });
  });
});

describe("fake pod provider orders", () => {
  const orderInput = {
    referenceId: "MP-1-R2",
    customerReferenceId: "c1",
    currency: "EUR",
    shipmentMethodUid: "fake-standard",
    recipient: {
      name: "Ana",
      email: "a@example.com",
      country: "PT",
      postalCode: "1000-001",
      city: "Lisboa",
      addressLine1: "Rua A",
    },
    items: [
      {
        itemReferenceId: "MP-1-R2-1",
        productUid: "fake-frame-30x40",
        quantity: 1,
        files: [{ type: "default", url: "https://files.example.com/a.pdf" }],
      },
    ],
  };

  it("creates once per reference and cancels", async () => {
    const provider = createFakePodProvider();
    const first = await provider.createOrder(orderInput);
    const second = await provider.createOrder(orderInput);
    expect(first).toEqual(second);
    const canceled = await provider.cancelOrder(
      first.kind === "created" ? first.order.externalId : "",
    );
    expect(canceled.status).toBe("canceled");
    expect(await provider.findOrderByReference("MP-1-R2")).toMatchObject({
      kind: "found",
      order: { status: "canceled" },
    });
    expect(await provider.findOrderByReference("other")).toMatchObject({ kind: "inconclusive" });
  });

  it("resolves a lost create response through search by reference", async () => {
    const provider = createFakePodProvider({ failure: "create_lost_response" });
    const result = await provider.createOrder(orderInput);
    expect(result.kind).toBe("unknown_outcome");
    expect(await provider.findOrderByReference("MP-1-R2")).toMatchObject({
      kind: "found",
      order: { referenceId: "MP-1-R2" },
    });
  });

  it("reports an inconclusive search instead of none when the filter is ignored", async () => {
    const provider = createFakePodProvider({ failure: "search_filter_ignored" });
    expect(await provider.findOrderByReference("MP-9")).toMatchObject({ kind: "inconclusive" });
  });
});
