import { describe, expect, it } from "vitest";
import {
  PodReadinessGap,
  evaluateCountryReadiness,
  evaluateVariantReadiness,
  type ReadinessSnapshot,
} from "@/lib/erp/pod/readiness";

const NOW = new Date("2026-11-27T12:00:00.000Z");
const FUTURE = "2026-11-27T12:15:00.000Z";
const PAST = "2026-11-27T11:00:00.000Z";

const ready = (): ReadinessSnapshot => ({
  supply: "external",
  link: { status: "verified", provider: "gelato" },
  provider: { active: true, environment: "production" },
  destinations: [{ country: "PT", status: "verified" }],
  quotes: [
    {
      country: "PT",
      currency: "EUR",
      productCents: 2400,
      shippingCents: 500,
      validUntil: FUTURE,
    },
  ],
  markets: [{ country: "PT", state: "open", currency: "EUR" }],
});

const gapsOf = (snapshot: ReadinessSnapshot) => evaluateCountryReadiness(snapshot, "PT", NOW).gaps;

describe("pod readiness", () => {
  it("is ready with no gaps and exposes the cost", () => {
    const result = evaluateCountryReadiness(ready(), "PT", NOW);
    expect(result).toEqual({
      country: "PT",
      ready: true,
      gaps: [],
      cost: { currency: "EUR", totalCents: 2900 },
    });
  });

  it("accepts a pilot market and a quote without expiry", () => {
    const snapshot = ready();
    snapshot.markets = [{ country: "PT", state: "pilot", currency: "EUR" }];
    snapshot.quotes = snapshot.quotes.map((quote) => ({ ...quote, validUntil: null }));
    expect(gapsOf(snapshot)).toEqual([]);
  });

  it("flags a variant that is not external", () => {
    const snapshot = { ...ready(), supply: "stock" };
    expect(gapsOf(snapshot)).toEqual([PodReadinessGap.SupplyNotExternal]);
  });

  it("flags missing, draft and retired links", () => {
    expect(gapsOf({ ...ready(), link: null })).toContain(PodReadinessGap.LinkMissing);
    expect(gapsOf({ ...ready(), link: { status: "retired", provider: "gelato" } })).toContain(
      PodReadinessGap.LinkMissing,
    );
    expect(gapsOf({ ...ready(), link: { status: "draft", provider: "gelato" } })).toEqual([
      PodReadinessGap.LinkNotVerified,
    ]);
  });

  it("flags inactive, absent and non-production providers", () => {
    expect(gapsOf({ ...ready(), provider: { active: false, environment: "production" } })).toEqual([
      PodReadinessGap.ProviderInactive,
    ]);
    expect(gapsOf({ ...ready(), provider: null })).toEqual([PodReadinessGap.ProviderInactive]);
    expect(gapsOf({ ...ready(), provider: { active: true, environment: "sandbox" } })).toEqual([
      PodReadinessGap.ProviderNotProduction,
    ]);
  });

  it("flags destinations that are missing, unverified or unavailable", () => {
    expect(gapsOf({ ...ready(), destinations: [] })).toEqual([
      PodReadinessGap.DestinationNotVerified,
    ]);
    for (const status of ["unverified", "unavailable"]) {
      expect(gapsOf({ ...ready(), destinations: [{ country: "PT", status }] })).toEqual([
        PodReadinessGap.DestinationNotVerified,
      ]);
    }
  });

  it("flags a missing quote", () => {
    const result = evaluateCountryReadiness({ ...ready(), quotes: [] }, "PT", NOW);
    expect(result.gaps).toEqual([PodReadinessGap.QuoteMissing]);
    expect(result.cost).toBeNull();
  });

  it("flags an expired quote", () => {
    const snapshot = ready();
    snapshot.quotes = snapshot.quotes.map((quote) => ({ ...quote, validUntil: PAST }));
    expect(gapsOf(snapshot)).toEqual([PodReadinessGap.QuoteExpired]);
  });

  it("treats a quote that expires exactly now as expired", () => {
    const snapshot = ready();
    snapshot.quotes = snapshot.quotes.map((quote) => ({
      ...quote,
      validUntil: NOW.toISOString(),
    }));
    expect(gapsOf(snapshot)).toEqual([PodReadinessGap.QuoteExpired]);
  });

  it("never coalesces a null cost to zero", () => {
    for (const patch of [
      { productCents: null },
      { shippingCents: null },
      { productCents: null, shippingCents: null },
    ]) {
      const snapshot = ready();
      snapshot.quotes = snapshot.quotes.map((quote) => ({ ...quote, ...patch }));
      const result = evaluateCountryReadiness(snapshot, "PT", NOW);
      expect(result.gaps).toEqual([PodReadinessGap.QuoteCostPending]);
      expect(result.ready).toBe(false);
      expect(result.cost).toBeNull();
    }
  });

  it("keeps a real zero cost as a valid cost", () => {
    const snapshot = ready();
    snapshot.quotes = snapshot.quotes.map((quote) => ({
      ...quote,
      productCents: 0,
      shippingCents: 0,
    }));
    expect(evaluateCountryReadiness(snapshot, "PT", NOW).cost).toEqual({
      currency: "EUR",
      totalCents: 0,
    });
  });

  it("flags a quote currency different from the market currency", () => {
    const snapshot = ready();
    snapshot.quotes = snapshot.quotes.map((quote) => ({ ...quote, currency: "USD" }));
    expect(gapsOf(snapshot)).toEqual([PodReadinessGap.CurrencyMismatch]);
  });

  it("flags markets that are closed, paused or absent", () => {
    for (const state of ["closed", "waitlist", "paused"]) {
      expect(gapsOf({ ...ready(), markets: [{ country: "PT", state, currency: "EUR" }] })).toEqual([
        PodReadinessGap.MarketNotOpen,
      ]);
    }
    expect(gapsOf({ ...ready(), markets: [] })).toContain(PodReadinessGap.MarketNotOpen);
  });

  it("picks the worst (highest total) valid costed quote in the market currency", () => {
    const snapshot = ready();
    snapshot.quotes = [
      {
        country: "PT",
        currency: "EUR",
        productCents: 2400,
        shippingCents: 1200,
        validUntil: FUTURE,
      },
      {
        country: "PT",
        currency: "EUR",
        productCents: 2400,
        shippingCents: 500,
        validUntil: FUTURE,
      },
      { country: "PT", currency: "EUR", productCents: 100, shippingCents: 100, validUntil: PAST },
      { country: "PT", currency: "USD", productCents: 1, shippingCents: 1, validUntil: FUTURE },
      {
        country: "PT",
        currency: "EUR",
        productCents: null,
        shippingCents: null,
        validUntil: FUTURE,
      },
    ];
    expect(evaluateCountryReadiness(snapshot, "PT", NOW).cost).toEqual({
      currency: "EUR",
      totalCents: 3600,
    });
  });

  it("ignores quotes of other countries", () => {
    const snapshot = ready();
    snapshot.quotes = snapshot.quotes.map((quote) => ({ ...quote, country: "BR" }));
    expect(gapsOf(snapshot)).toEqual([PodReadinessGap.QuoteMissing]);
  });

  it("accumulates gaps and evaluates every market sorted by country", () => {
    const snapshot: ReadinessSnapshot = {
      ...ready(),
      link: null,
      provider: null,
      quotes: [],
      markets: [
        { country: "PT", state: "closed", currency: "EUR" },
        { country: "BR", state: "closed", currency: "BRL" },
      ],
    };
    const result = evaluateVariantReadiness(snapshot, NOW);
    expect(result.map((item) => item.country)).toEqual(["BR", "PT"]);
    expect(result.every((item) => !item.ready)).toBe(true);
    expect(result[0]?.gaps).toEqual([
      PodReadinessGap.LinkMissing,
      PodReadinessGap.MarketNotOpen,
      PodReadinessGap.QuoteMissing,
    ]);
  });
});
