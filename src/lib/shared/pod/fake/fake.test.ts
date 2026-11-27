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

  it("is deterministic", async () => {
    const provider = createFakePodProvider();
    expect(await provider.quote(input)).toEqual(await provider.quote(input));
  });

  it("lists destinations and returns products", async () => {
    const provider = createFakePodProvider();
    expect(await provider.listDestinations?.("fake-poster-50x70")).toEqual(["PT"]);
    expect((await provider.getProduct("fake-poster-50x70")).title).toBe("Poster 50x70");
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
