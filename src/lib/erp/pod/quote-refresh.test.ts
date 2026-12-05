import { describe, expect, it } from "vitest";
import {
  PodFailureKey,
  PodResolutionCode,
  PodResolutionError,
  POD_NOT_ATTEMPTED_KEY,
  isTransientDbError,
  splitFreshTargets,
  classifyPodFailure,
  refreshCountryQuotes,
  resolvePodProvider,
  type QuoteRecord,
} from "@/lib/erp/pod/quote-refresh";
import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import { createFakePodProvider } from "@/lib/shared/pod/fake";
import type { PodProvider } from "@/lib/shared/pod/provider";

const factories = { gelato: () => createFakePodProvider() };

const codeOf = (action: () => unknown) => {
  try {
    action();
  } catch (error) {
    return error instanceof PodResolutionError ? error.code : "other";
  }
  return null;
};

describe("resolvePodProvider", () => {
  it("rejects an unknown provider", () => {
    expect(
      codeOf(() => resolvePodProvider({ code: "gelato", row: null, apiKey: "k", factories })),
    ).toBe(PodResolutionCode.NotFound);
  });

  it("rejects an inactive provider before reading any key", () => {
    expect(
      codeOf(() =>
        resolvePodProvider({ code: "gelato", row: { active: false }, apiKey: "k", factories }),
      ),
    ).toBe(PodResolutionCode.Inactive);
  });

  it("requires a configured key and a known adapter", () => {
    const row = { active: true };
    expect(
      codeOf(() => resolvePodProvider({ code: "gelato", row, apiKey: undefined, factories })),
    ).toBe(PodResolutionCode.NotConfigured);
    expect(codeOf(() => resolvePodProvider({ code: "gelato", row, apiKey: "  ", factories }))).toBe(
      PodResolutionCode.NotConfigured,
    );
    expect(codeOf(() => resolvePodProvider({ code: "other", row, apiKey: "k", factories }))).toBe(
      PodResolutionCode.NotConfigured,
    );
  });

  it("injects the key into the factory", () => {
    let received = "";
    resolvePodProvider({
      code: "gelato",
      row: { active: true },
      apiKey: " secret ",
      factories: {
        gelato: (key) => {
          received = key;
          return createFakePodProvider();
        },
      },
    });
    expect(received).toBe("secret");
  });
});

describe("classifyPodFailure", () => {
  it("maps typed provider errors to domain keys", () => {
    expect(classifyPodFailure(new PodError(PodErrorCode.Auth, 401))).toMatchObject({
      key: PodFailureKey.Auth,
      retryable: false,
    });
    expect(classifyPodFailure(new PodError(PodErrorCode.Timeout))).toMatchObject({
      key: PodFailureKey.Unavailable,
      retryable: true,
    });
    expect(classifyPodFailure(new PodError(PodErrorCode.RateLimited, 429)).retryable).toBe(true);
    expect(classifyPodFailure(new PodError(PodErrorCode.InvalidRequest, 400))).toMatchObject({
      key: PodFailureKey.Rejected,
      retryable: false,
    });
    expect(classifyPodFailure(new PodError(PodErrorCode.UnexpectedResponse, 200)).key).toBe(
      PodFailureKey.Rejected,
    );
    expect(classifyPodFailure(new Error("boom"))).toMatchObject({
      key: PodFailureKey.Unavailable,
      retryable: true,
    });
    expect(classifyPodFailure(new PodError(PodErrorCode.RateLimited, 429))).toMatchObject({
      key: PodFailureKey.RateLimited,
      rateLimited: true,
    });
  });
});

describe("refreshCountryQuotes", () => {
  const collector = (failOn?: number) => {
    const records: QuoteRecord[] = [];
    return {
      records,
      record: async (record: QuoteRecord) => {
        if (failOn !== undefined && records.length === failOn) return "pod_link_not_found";
        records.push(record);
        return null;
      },
    };
  };

  it("records one row per shipment method with cents and currency", async () => {
    const sink = collector();
    const outcomes = await refreshCountryQuotes({
      provider: createFakePodProvider(),
      productUid: "fake-frame-30x40",
      targets: [{ country: "PT", currency: "EUR" }],
      record: sink.record,
    });
    expect(outcomes).toEqual([{ country: "PT", ok: true, recorded: 2, pending: 0 }]);
    expect(sink.records[0]).toMatchObject({
      country: "PT",
      currency: "EUR",
      productCents: 2400,
      shippingCents: 500,
      shipmentMethod: "fake-standard",
      etaMinDays: 5,
      etaMaxDays: 8,
    });
  });

  it("keeps null costs as null and counts them as pending", async () => {
    const sink = collector();
    const outcomes = await refreshCountryQuotes({
      provider: {
        ...createFakePodProvider(),
        getProduct: async () => ({ productUid: "x", title: null, details: null }),
        quote: async () => [
          {
            quoteRef: null,
            groupIndex: 0,
            shipmentMethodUid: "m",
            itemsCents: null,
            shippingCents: null,
            priceCents: 700,
            currency: "EUR",
            minDeliveryDays: null,
            maxDeliveryDays: null,
            validUntil: "2026-11-27T12:15:00.000Z",
            confidence: "confirmed",
            unconfirmedReasons: [],
            details: null,
          },
        ],
      },
      productUid: "x",
      targets: [{ country: "PT", currency: "EUR" }],
      record: sink.record,
    });
    expect(outcomes).toEqual([{ country: "PT", ok: true, recorded: 1, pending: 1 }]);
    expect(sink.records[0]?.productCents).toBeNull();
    expect(sink.records[0]?.shippingCents).toBeNull();
  });

  it("isolates a provider failure per country and keeps going", async () => {
    const sink = collector();
    const outcomes = await refreshCountryQuotes({
      provider: createFakePodProvider(),
      productUid: "fake-poster-50x70",
      targets: [
        { country: "JP", currency: "EUR" },
        { country: "PT", currency: "EUR" },
      ],
      record: sink.record,
    });
    expect(outcomes[0]).toMatchObject({
      country: "JP",
      ok: false,
      recorded: 0,
      failureKey: PodFailureKey.Rejected,
      retryable: false,
    });
    expect(outcomes[1]).toMatchObject({ country: "PT", ok: true });
  });

  it("reports retryable provider outages and records nothing", async () => {
    const sink = collector();
    const outcomes = await refreshCountryQuotes({
      provider: createFakePodProvider({ failure: "server_error" }),
      productUid: "fake-frame-30x40",
      targets: [{ country: "PT", currency: "EUR" }],
      record: sink.record,
    });
    expect(outcomes[0]).toMatchObject({
      ok: false,
      failureKey: PodFailureKey.Unavailable,
      retryable: true,
    });
    expect(sink.records).toHaveLength(0);
  });

  it("stops a country on a recorder error and surfaces its key", async () => {
    const sink = collector(1);
    const outcomes = await refreshCountryQuotes({
      provider: createFakePodProvider(),
      productUid: "fake-frame-30x40",
      targets: [{ country: "PT", currency: "EUR" }],
      record: sink.record,
    });
    expect(outcomes[0]).toMatchObject({
      ok: false,
      recorded: 1,
      failureKey: "pod_link_not_found",
    });
  });
});

describe("rate limit and freshness", () => {
  const rateLimitedAt = (limitedCountry: string): PodProvider => {
    const base = createFakePodProvider();
    return {
      ...base,
      quote: async (input) => {
        if (input.shipTo.country === limitedCountry)
          throw new PodError(PodErrorCode.RateLimited, 429);
        return base.quote(input);
      },
    };
  };

  it("halts the batch at the first 429 and reports the rest as not attempted", async () => {
    const calls: string[] = [];
    const inner = rateLimitedAt("BR");
    const provider: PodProvider = {
      ...inner,
      quote: async (input) => {
        calls.push(input.shipTo.country);
        return inner.quote(input);
      },
    };
    const outcomes = await refreshCountryQuotes({
      provider,
      productUid: "fake-frame-30x40",
      targets: [
        { country: "PT", currency: "EUR" },
        { country: "BR", currency: "EUR" },
        { country: "ES", currency: "EUR" },
        { country: "FR", currency: "EUR" },
      ],
      record: async () => null,
    });
    expect(calls).toEqual(["PT", "BR"]);
    expect(outcomes[0]).toMatchObject({ country: "PT", ok: true });
    expect(outcomes[1]).toMatchObject({
      country: "BR",
      ok: false,
      failureKey: PodFailureKey.RateLimited,
      retryable: true,
      notAttempted: false,
    });
    expect(outcomes.slice(2)).toEqual([
      expect.objectContaining({
        country: "ES",
        notAttempted: true,
        failureKey: POD_NOT_ATTEMPTED_KEY,
      }),
      expect.objectContaining({
        country: "FR",
        notAttempted: true,
        failureKey: POD_NOT_ATTEMPTED_KEY,
      }),
    ]);
  });

  it("treats transient database errors as retryable", () => {
    expect(isTransientDbError("TypeError: fetch failed")).toBe(true);
    expect(isTransientDbError("connection timeout")).toBe(true);
    expect(isTransientDbError("pod_link_not_found")).toBe(false);
  });

  const now = new Date(1_800_000_000_000);
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const later = new Date(now.getTime() + 600_000).toISOString();
  const targets = [
    { country: "PT", currency: "EUR" },
    { country: "BR", currency: "EUR" },
  ];

  it("separates countries with a recent live quote", () => {
    const quotes = [
      { country: "PT", quotedAt: ago(2), validUntil: later },
      { country: "BR", quotedAt: ago(9), validUntil: later },
    ];
    const split = splitFreshTargets(targets, quotes, now, 5);
    expect(split.fresh.map((t) => t.country)).toEqual(["PT"]);
    expect(split.stale.map((t) => t.country)).toEqual(["BR"]);
  });

  it("does not count an expired recent quote as fresh", () => {
    const quotes = [{ country: "PT", quotedAt: ago(1), validUntil: ago(0.5) }];
    expect(splitFreshTargets(targets, quotes, now, 5).fresh).toEqual([]);
  });

  it("treats every target as stale when there are no quotes", () => {
    expect(splitFreshTargets(targets, [], now, 5).stale).toHaveLength(2);
  });
});
