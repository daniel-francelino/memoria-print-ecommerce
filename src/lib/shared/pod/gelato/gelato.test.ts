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
      validUntil: "1970-01-01T00:15:00.000Z",
    });
    const init = fetchImpl.mock.calls[0]?.[1];
    expect((init?.headers as Record<string, string>)[GELATO_API_KEY_HEADER]).toBe("test-key");
  });

  it("maps a product keeping the rest unknown", async () => {
    const provider = build(async () => json({ productUid: "uid-1", title: "T", x: 1 }));
    expect(await provider.getProduct("uid-1")).toMatchObject({ productUid: "uid-1", title: "T" });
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
