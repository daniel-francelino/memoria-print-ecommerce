import { describe, expect, it } from "vitest";
import {
  EconomicsStatus,
  QuoteEnvironment,
  QuoteSource,
  TaxStatus,
} from "@/lib/shared/markets/pricing-types";
import { MarginKind, ShippingMode } from "@/lib/shared/markets/types";
import {
  feeCents,
  marginRequiredCents,
  parseMarginShortfall,
  unitEconomics,
  type EconomicsInput,
  type EconomicsMethod,
  type EconomicsQuote,
} from "@/lib/shared/markets/unit-economics";

const DAY = 86400;

const quote = (overrides: Partial<EconomicsQuote> = {}): EconomicsQuote => ({
  productCents: 1000,
  shippingCents: 500,
  currency: "EUR",
  environment: QuoteEnvironment.Production,
  source: QuoteSource.Provider,
  ageSeconds: 60,
  quotedAt: 1000,
  id: 1,
  ...overrides,
});

const method = (overrides: Partial<EconomicsMethod> = {}): EconomicsMethod => ({
  code: "card",
  feeBps: 150,
  feeFixedCents: 25,
  feeCurrency: "EUR",
  ...overrides,
});

const base = (overrides: Partial<EconomicsInput> = {}): EconomicsInput => ({
  marketCurrency: "EUR",
  shippingMode: ShippingMode.Quoted,
  flatRatesCents: [],
  priceCents: 1406,
  strict: false,
  maxAgeSeconds: null,
  quotes: [quote()],
  minMargin: { kind: MarginKind.PercentBps, value: 2500 },
  methods: [method()],
  ...overrides,
});

describe("rounding helpers", () => {
  it("rounds the fee half up in integer cents over the total", () => {
    expect(feeCents(100, 150, 0)).toBe(2);
    expect(feeCents(1906, 150, 25)).toBe(54);
  });

  it("rounds the required margin up over the price", () => {
    expect(marginRequiredCents(1406, MarginKind.PercentBps, 2500)).toBe(352);
    expect(marginRequiredCents(1405, MarginKind.PercentBps, 2500)).toBe(352);
    expect(marginRequiredCents(1405, MarginKind.AbsoluteCents, 300)).toBe(300);
  });
});

describe("unitEconomics, quoted shipping passed through", () => {
  it("accepts exactly the minimum price and charges the fee on price plus shipping", () => {
    expect(unitEconomics(base())).toEqual({
      status: EconomicsStatus.Ok,
      currency: "EUR",
      priceCents: 1406,
      totalCents: 1906,
      productCents: 1000,
      shippingCents: 500,
      shippingMode: ShippingMode.Quoted,
      shippingChargedCents: 500,
      shippingRateCents: null,
      costCents: 1000,
      taxStatus: TaxStatus.NotModeled,
      taxCents: null,
      feeCents: 54,
      feeMethod: "card",
      marginRequiredCents: 352,
      marginCents: 352,
      minPriceCents: 1406,
      shortfallCents: 0,
    });
  });

  it("fails one cent below the minimum", () => {
    const result = unitEconomics(base({ priceCents: 1405 }));
    expect(result.status).toBe(EconomicsStatus.BelowMinimum);
    expect(result.minPriceCents).toBe(1406);
    expect(result.shortfallCents).toBe(1);
    expect(result.marginCents).toBe(351);
  });

  it("reports the shortfall for a clearly low price", () => {
    const result = unitEconomics(base({ priceCents: 1400 }));
    expect(result.status).toBe(EconomicsStatus.BelowMinimum);
    expect(result.feeCents).toBe(54);
    expect(result.marginRequiredCents).toBe(350);
    expect(result.marginCents).toBe(346);
    expect(result.shortfallCents).toBe(6);
  });

  it("drops below the gate when only the fee rate rises", () => {
    const result = unitEconomics(base({ methods: [method({ feeBps: 200 })] }));
    expect(result.status).toBe(EconomicsStatus.BelowMinimum);
    expect(result.feeCents).toBe(63);
    expect(result.marginCents).toBe(343);
    expect(result.minPriceCents).toBe(1418);
    expect(result.shortfallCents).toBe(12);
  });

  it("treats a real zero shipping cost as valid", () => {
    const result = unitEconomics(base({ quotes: [quote({ shippingCents: 0 })], priceCents: null }));
    expect(result.status).toBe(EconomicsStatus.PriceUnknown);
    expect(result.costCents).toBe(1000);
    expect(result.shippingChargedCents).toBe(0);
    expect(result.minPriceCents).toBe(1395);
  });

  it("supports an absolute minimum margin", () => {
    const input = base({
      quotes: [quote({ shippingCents: 0 })],
      minMargin: { kind: MarginKind.AbsoluteCents, value: 300 },
    });
    expect(unitEconomics({ ...input, priceCents: 1345 })).toMatchObject({
      status: EconomicsStatus.Ok,
      minPriceCents: 1345,
      feeCents: 45,
      marginCents: 300,
    });
    expect(unitEconomics({ ...input, priceCents: 1344 }).status).toBe(EconomicsStatus.BelowMinimum);
  });

  it("uses the dearest method and the highest minimum", () => {
    const methods = [
      method({ code: "card" }),
      method({ code: "wallet", feeBps: 290, feeFixedCents: 0 }),
    ];
    const result = unitEconomics(base({ methods, priceCents: 1407 }));
    expect(result.status).toBe(EconomicsStatus.Ok);
    expect(result.minPriceCents).toBe(1407);
    expect(result.feeMethod).toBe("wallet");
    expect(result.feeCents).toBe(55);
    expect(unitEconomics(base({ methods, priceCents: 1406 })).status).toBe(
      EconomicsStatus.BelowMinimum,
    );
  });

  it("breaks fee ties by ASCII code order", () => {
    const methods = [
      method({ code: "b_pay" }),
      method({ code: "a_pay" }),
      method({ code: "B_pay" }),
    ];
    expect(unitEconomics(base({ methods })).feeMethod).toBe("B_pay");
  });
});

describe("unitEconomics, fixed shipping per zone", () => {
  it("embeds shipping in the price and uses the quoted shipping as cost", () => {
    const input = base({
      shippingMode: ShippingMode.FlatZone,
      flatRatesCents: [400, 500],
      priceCents: 2075,
    });
    expect(unitEconomics(input)).toMatchObject({
      status: EconomicsStatus.Ok,
      shippingMode: ShippingMode.FlatZone,
      shippingChargedCents: 0,
      shippingRateCents: 500,
      totalCents: 2075,
      costCents: 1500,
      feeCents: 56,
      marginCents: 519,
      minPriceCents: 2075,
    });
    expect(unitEconomics({ ...input, priceCents: 2074 }).status).toBe(EconomicsStatus.BelowMinimum);
  });

  it("blocks without an active fixed rate", () => {
    const result = unitEconomics(base({ shippingMode: ShippingMode.FlatZone, flatRatesCents: [] }));
    expect(result.status).toBe(EconomicsStatus.ShippingUnset);
    expect(result.costCents).toBeNull();
  });
});

describe("unitEconomics, blockers", () => {
  it("blocks when any live line has an unknown cost instead of using zero", () => {
    for (const quotes of [
      [],
      [quote({ productCents: null })],
      [quote({ shippingCents: null })],
      [quote({ productCents: null, shippingCents: null })],
      [quote(), quote({ id: 2, productCents: null })],
    ]) {
      const result = unitEconomics(base({ quotes }));
      expect(result.status).toBe(EconomicsStatus.CostUnknown);
      expect(result.costCents).toBeNull();
      expect(result.minPriceCents).toBeNull();
    }
  });

  it("uses the worst line and breaks ties by newest quote, then id", () => {
    const worse = unitEconomics(
      base({
        quotes: [
          quote({ id: 1, productCents: 900, shippingCents: 400 }),
          quote({ id: 2, productCents: 1000, shippingCents: 500 }),
        ],
      }),
    );
    expect(worse.productCents).toBe(1000);
    const tie = unitEconomics(
      base({
        quotes: [
          quote({ id: 1, productCents: 600, shippingCents: 900, quotedAt: 1000 }),
          quote({ id: 2, productCents: 1000, shippingCents: 500, quotedAt: 2000 }),
        ],
      }),
    );
    expect(tie.productCents).toBe(1000);
    const byId = unitEconomics(
      base({
        quotes: [
          quote({ id: 7, productCents: 600, shippingCents: 900 }),
          quote({ id: 3, productCents: 1000, shippingCents: 500 }),
        ],
      }),
    );
    expect(byId.productCents).toBe(600);
  });

  it("blocks when the quote currency differs from the market", () => {
    expect(unitEconomics(base({ quotes: [quote({ currency: "USD" })] })).status).toBe(
      EconomicsStatus.CurrencyMismatch,
    );
  });

  it("refuses sandbox, manual and stale quotes only when strict", () => {
    const sandbox = [quote({ environment: QuoteEnvironment.Sandbox })];
    const manual = [quote({ source: QuoteSource.Manual })];
    const stale = [quote({ ageSeconds: 8 * DAY })];
    expect(unitEconomics(base({ quotes: sandbox })).status).toBe(EconomicsStatus.Ok);
    expect(unitEconomics(base({ quotes: manual })).status).toBe(EconomicsStatus.Ok);
    expect(unitEconomics(base({ quotes: stale, maxAgeSeconds: 7 * DAY })).status).toBe(
      EconomicsStatus.Ok,
    );
    expect(unitEconomics(base({ quotes: sandbox, strict: true })).status).toBe(
      EconomicsStatus.QuoteSandbox,
    );
    expect(unitEconomics(base({ quotes: manual, strict: true })).status).toBe(
      EconomicsStatus.QuoteManual,
    );
    expect(
      unitEconomics(base({ quotes: stale, strict: true, maxAgeSeconds: 7 * DAY })).status,
    ).toBe(EconomicsStatus.QuoteStale);
    expect(unitEconomics(base({ quotes: stale, strict: true, maxAgeSeconds: null })).status).toBe(
      EconomicsStatus.Ok,
    );
  });

  it("blocks without a minimum margin", () => {
    expect(unitEconomics(base({ minMargin: null })).status).toBe(EconomicsStatus.MarginUnset);
  });

  it("blocks without an enabled method or with an unknown fee", () => {
    expect(unitEconomics(base({ methods: [] })).status).toBe(EconomicsStatus.PaymentMethodMissing);
    for (const bad of [
      method({ feeBps: null }),
      method({ feeFixedCents: null }),
      method({ feeCurrency: "USD" }),
    ]) {
      expect(unitEconomics(base({ methods: [bad] })).status).toBe(EconomicsStatus.FeeUnknown);
    }
  });

  it("accepts an explicit zero fee", () => {
    const result = unitEconomics(
      base({ methods: [method({ feeBps: 0, feeFixedCents: 0 })], priceCents: 1400 }),
    );
    expect(result.status).toBe(EconomicsStatus.Ok);
    expect(result.feeCents).toBe(0);
  });

  it("is impossible when fee and margin take the whole price", () => {
    const result = unitEconomics(base({ methods: [method({ feeBps: 7500, feeFixedCents: 0 })] }));
    expect(result.status).toBe(EconomicsStatus.Impossible);
    expect(result.minPriceCents).toBeNull();
  });

  it("is impossible when the minimum passes the price ceiling", () => {
    const result = unitEconomics(base({ quotes: [quote({ productCents: 99_999_999 })] }));
    expect(result.status).toBe(EconomicsStatus.Impossible);
  });

  it("is impossible when an absolute margin alone passes the price ceiling", () => {
    const result = unitEconomics(
      base({ minMargin: { kind: MarginKind.AbsoluteCents, value: 100_000_000 } }),
    );
    expect(result.status).toBe(EconomicsStatus.Impossible);
    expect(result.minPriceCents).toBeNull();
  });

  it("never reports tax as zero", () => {
    const result = unitEconomics(base());
    expect(result.taxStatus).toBe(TaxStatus.NotModeled);
    expect(result.taxCents).toBeNull();
  });
});

describe("parseMarginShortfall", () => {
  it("reads the amounts from the error detail", () => {
    expect(parseMarginShortfall("shortfall_cents=75 min_price_cents=2075 currency=EUR")).toEqual({
      shortfallCents: 75,
      minPriceCents: 2075,
      currency: "EUR",
    });
    expect(parseMarginShortfall("other")).toBeNull();
  });
});
