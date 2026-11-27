import { describe, expect, it } from "vitest";
import { EconomicsStatus, QuoteEnvironment, QuoteSource } from "@/lib/shared/markets/pricing-types";
import {
  QuoteInputError,
  computePublicQuote,
  computeQuote,
  normalizeQuoteLines,
  variantSellable,
  type QuoteFacts,
  type QuoteMarketFacts,
  type QuoteVariantFacts,
  type VariantSellabilityFacts,
} from "@/lib/shared/markets/quote";
import { publicQuoteOutput, quoteInput, quoteOutput } from "@/lib/shared/markets/quote-schemas";
import {
  PublicQuoteBlocker,
  QUOTE_MAX_QUANTITY,
  QUOTE_MAX_TOTAL_CENTS,
  QUOTE_TECHNICAL_MAX_QUANTITY,
  QuoteBlocker,
  QuoteLineStatus,
  QuoteShippingStatus,
  QuoteStatus,
  QuoteTaxStatus,
  publicBlockerMessage,
  publicQuoteBlockerLabels,
} from "@/lib/shared/markets/quote-types";
import { MarginKind, MarketState, ShippingMode } from "@/lib/shared/markets/types";
import {
  unitEconomics,
  type EconomicsInput,
  type EconomicsQuote,
} from "@/lib/shared/markets/unit-economics";

const DAY = 86400;
const QUOTED_AT = "2026-11-27T12:00:00.000000Z";

const ID = {
  a: "a0000000-0000-4000-8000-000000000001",
  b: "a0000000-0000-4000-8000-000000000002",
  c: "a0000000-0000-4000-8000-000000000003",
  d: "a0000000-0000-4000-8000-000000000004",
  e: "a0000000-0000-4000-8000-000000000005",
  f: "a0000000-0000-4000-8000-000000000006",
  g: "a0000000-0000-4000-8000-000000000007",
  h: "a0000000-0000-4000-8000-000000000008",
  i: "a0000000-0000-4000-8000-000000000009",
  j: "a0000000-0000-4000-8000-00000000000a",
  k: "a0000000-0000-4000-8000-00000000000b",
  l: "a0000000-0000-4000-8000-00000000000c",
  m: "a0000000-0000-4000-8000-00000000000d",
  n: "a0000000-0000-4000-8000-00000000000e",
  o: "a0000000-0000-4000-8000-00000000000f",
  p: "a0000000-0000-4000-8000-000000000010",
  q: "a0000000-0000-4000-8000-000000000011",
};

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

const economicsOf = (
  priceCents: number,
  quoteOverrides: Partial<EconomicsQuote> = {},
  inputOverrides: Partial<EconomicsInput> = {},
): QuoteVariantFacts["economics"] => {
  const eco = unitEconomics({
    marketCurrency: "EUR",
    shippingMode: ShippingMode.Quoted,
    flatRatesCents: [],
    priceCents,
    strict: true,
    maxAgeSeconds: null,
    quotes: [quote(quoteOverrides)],
    minMargin: { kind: MarginKind.PercentBps, value: 2500 },
    methods: [{ code: "card", feeBps: 150, feeFixedCents: 25, feeCurrency: "EUR" }],
    ...inputOverrides,
  });
  return { status: eco.status, shippingChargedCents: eco.shippingChargedCents };
};

const READY: VariantSellabilityFacts = {
  external: true,
  variantActive: true,
  productActive: true,
  linkVerified: true,
  destinationVerified: true,
  providerProduction: true,
};

const variant = (
  priceCents: number | null,
  economics: QuoteVariantFacts["economics"],
  sellability: Partial<VariantSellabilityFacts> = {},
): QuoteVariantFacts => ({
  activePrice: priceCents === null ? null : { cents: priceCents, currency: "EUR" },
  sellable: variantSellable({ ...READY, ...sellability }),
  economics,
});

const market = (overrides: Partial<QuoteMarketFacts> = {}): QuoteMarketFacts => ({
  state: MarketState.Pilot,
  country: "PT",
  currency: "EUR",
  shippingMode: ShippingMode.Quoted,
  paymentMethods: ["card"],
  hasActiveTaxRule: false,
  ...overrides,
});

const variants: Record<string, QuoteVariantFacts> = {
  [ID.a]: variant(1406, economicsOf(1406)),
  [ID.b]: variant(1395, economicsOf(1395, { shippingCents: 0 })),
  [ID.c]: variant(
    2080,
    economicsOf(2080, {}, { shippingMode: ShippingMode.FlatZone, flatRatesCents: [0] }),
  ),
  [ID.d]: variant(1406, economicsOf(1406, { environment: QuoteEnvironment.Sandbox })),
  [ID.e]: variant(1406, economicsOf(1406, { source: QuoteSource.Manual })),
  [ID.f]: variant(1406, economicsOf(1406, { ageSeconds: 10 * DAY }, { maxAgeSeconds: 7 * DAY })),
  [ID.g]: variant(8647, economicsOf(8647, { shippingCents: 0 })),
  [ID.h]: variant(100_000_000, economicsOf(100_000_000)),
  [ID.i]: variant(null, economicsOf(1406)),
  [ID.j]: variant(1406, economicsOf(1406), { linkVerified: false }),
  [ID.k]: variant(1405, economicsOf(1405)),
  [ID.l]: variant(1406, economicsOf(1406, { productCents: null })),
  [ID.m]: {
    activePrice: { cents: 1406, currency: "GBP" },
    sellable: true,
    economics: economicsOf(1406),
  },
  [ID.n]: variant(1406, economicsOf(1406), { variantActive: false }),
  [ID.o]: variant(1406, economicsOf(1406), { productActive: false }),
  [ID.p]: variant(1406, economicsOf(1406), { productActive: false }),
  [ID.q]: variant(100_000_000, economicsOf(100_000_000, { shippingCents: 14_747_000 })),
};

const facts = (marketOverrides: Partial<QuoteMarketFacts> | null = {}): QuoteFacts => ({
  market: marketOverrides === null ? null : market(marketOverrides),
  variants,
  quotedAt: QUOTED_AT,
});

const line = (variantId: string, quantity: unknown) => ({ variantId, quantity });
const request = (lines: unknown, country = "PT", region: string | null = null) => ({
  country,
  region,
  lines,
});
const run = (lines: unknown, factOverrides: QuoteFacts = facts(), country = "PT") =>
  computeQuote(request(lines, country), factOverrides);
const runPublic = (lines: unknown, factOverrides: QuoteFacts = facts(), country = "PT") =>
  computePublicQuote(request(lines, country), factOverrides);

const INTERNAL_CODES = Object.values(QuoteBlocker).filter(
  (code) =>
    !(Object.values(PublicQuoteBlocker) as string[]).includes(code) ||
    code === QuoteBlocker.TaxNotModeled,
);

describe("shop_quote golden vectors (same numbers and labels as supabase/tests/L11.sql)", () => {
  it("V01 one line, quoted shipping passed through, tax not modeled", () => {
    expect(run([line(ID.a, 1)])).toEqual({
      status: QuoteStatus.Ok,
      blockers: [],
      maxQuantityPerItem: 10,
      currency: "EUR",
      lines: [
        {
          variantId: ID.a,
          quantity: 1,
          unitPriceCents: 1406,
          lineTotalCents: 1406,
          status: QuoteLineStatus.Ok,
        },
      ],
      subtotalCents: 1406,
      shippingStatus: QuoteShippingStatus.Charged,
      shippingCents: 500,
      tax: { status: QuoteTaxStatus.NotModeled, cents: null },
      totalCents: 1906,
      paymentMethods: ["card"],
      quotedAt: QUOTED_AT,
    });
  });

  it("V02 two lines add up", () => {
    const result = run([line(ID.a, 2), line(ID.b, 1)]);
    expect(result.subtotalCents).toBe(4207);
    expect(result.shippingCents).toBe(1000);
    expect(result.totalCents).toBe(5207);
    expect(result.lines.map((l) => l.lineTotalCents)).toEqual([2812, 1395]);
  });

  it("V03 N lines", () => {
    const result = run([line(ID.a, 3), line(ID.b, 2), line(ID.g, 1)]);
    expect(result.subtotalCents).toBe(15_655);
    expect(result.shippingCents).toBe(1500);
    expect(result.totalCents).toBe(17_155);
  });

  it("V04 the per-item ceiling of 10 is accepted and shipping is the sum per unit", () => {
    expect(QUOTE_MAX_QUANTITY).toBe(10);
    expect(QUOTE_TECHNICAL_MAX_QUANTITY).toBe(999);
    const result = run([line(ID.a, 10)]);
    expect(result.subtotalCents).toBe(14_060);
    expect(result.shippingCents).toBe(5000);
    expect(result.totalCents).toBe(19_060);
    expect(run([line(ID.a, 11)]).blockers).toEqual([QuoteBlocker.QuantityTooLarge]);
  });

  it("V05 a real zero freight is charged zero, not unavailable", () => {
    const result = run([line(ID.b, 1)]);
    expect(result.shippingStatus).toBe(QuoteShippingStatus.Charged);
    expect(result.shippingCents).toBe(0);
    expect(result.totalCents).toBe(1395);
  });

  it("V06 flat zone shipping is embedded, with no separate line", () => {
    const flat = facts({ shippingMode: ShippingMode.FlatZone });
    const one = run([line(ID.c, 1)], flat);
    expect(one.shippingStatus).toBe(QuoteShippingStatus.Included);
    expect(one.shippingCents).toBe(0);
    expect(one.totalCents).toBe(2080);
    expect(run([line(ID.c, 2)], flat).totalCents).toBe(4160);
  });

  it("V07 to V10 blocked economics refuse the total and keep the internal reason", () => {
    const cases: [string, string, QuoteBlocker][] = [
      ["V07", ID.d, QuoteBlocker.QuoteSandbox],
      ["V08", ID.e, QuoteBlocker.QuoteManual],
      ["V09", ID.f, QuoteBlocker.QuoteStale],
      ["V10", ID.l, QuoteBlocker.CostUnknown],
    ];
    for (const [, id, blocker] of cases) {
      const result = run([line(id, 1)]);
      expect(result.status).toBe(QuoteStatus.Blocked);
      expect(result.blockers).toEqual([blocker]);
      expect(result.lines[0]?.status).toBe(blocker);
      expect(result.totalCents).toBeNull();
      expect(result.shippingCents).toBeNull();
      expect(result.shippingStatus).toBe(QuoteShippingStatus.Unavailable);
    }
  });

  it("V11 one cent decides the margin gate (half-up fee rounding)", () => {
    const below = run([line(ID.k, 1)]);
    expect(below.blockers).toEqual([QuoteBlocker.MarginBelowMinimum]);
    expect(below.subtotalCents).toBe(1405);
    expect(run([line(ID.a, 1)]).blockers).toEqual([]);
  });

  it("V12 no active price", () => {
    const result = run([line(ID.i, 1)]);
    expect(result.blockers).toEqual([QuoteBlocker.PriceUnavailable]);
    expect(result.lines[0]).toEqual({
      variantId: ID.i,
      quantity: 1,
      unitPriceCents: null,
      lineTotalCents: null,
      status: QuoteLineStatus.PriceUnavailable,
    });
    expect(result.subtotalCents).toBeNull();
  });

  it("V13 variant without a verified link or destination or production provider", () => {
    const result = run([line(ID.j, 1)]);
    expect(result.blockers).toEqual([QuoteBlocker.VariantNotSellable]);
    expect(result.totalCents).toBeNull();
    const parts: Partial<VariantSellabilityFacts>[] = [
      { external: false },
      { linkVerified: false },
      { destinationVerified: false },
      { providerProduction: false },
    ];
    for (const part of parts) {
      expect(variantSellable({ ...READY, ...part })).toBe(false);
    }
    expect(variantSellable(READY)).toBe(true);
  });

  it("V14 inactive variation is not sellable", () => {
    expect(variantSellable({ ...READY, variantActive: false })).toBe(false);
    const result = run([line(ID.n, 1)]);
    expect(result.blockers).toEqual([QuoteBlocker.VariantNotSellable]);
    expect(result.totalCents).toBeNull();
  });

  it("V15 product in draft is not sellable", () => {
    expect(variantSellable({ ...READY, productActive: false })).toBe(false);
    expect(run([line(ID.o, 1)]).blockers).toEqual([QuoteBlocker.VariantNotSellable]);
  });

  it("V16 archived product is not sellable", () => {
    expect(run([line(ID.p, 1)]).blockers).toEqual([QuoteBlocker.VariantNotSellable]);
    expect(runPublic([line(ID.p, 1)]).blockers).toEqual([PublicQuoteBlocker.ItemUnavailable]);
  });

  it("V17 closed, waitlist, paused and unknown markets do not quote", () => {
    const states = [MarketState.Closed, MarketState.Waitlist, MarketState.Paused];
    for (const state of states) {
      const result = run([line(ID.a, 1)], facts({ state }));
      expect(result.status).toBe(QuoteStatus.Blocked);
      expect(result.blockers).toEqual([QuoteBlocker.MarketNotOpen]);
      expect(result.currency).toBeNull();
      expect(result.lines[0]).toEqual({
        variantId: ID.a,
        quantity: 1,
        unitPriceCents: null,
        lineTotalCents: null,
        status: QuoteLineStatus.NotEvaluated,
      });
      expect(result.subtotalCents).toBeNull();
      expect(result.paymentMethods).toEqual([]);
    }
    expect(run([line(ID.a, 1)], facts(null)).blockers).toEqual([QuoteBlocker.MarketNotOpen]);
    expect(run([line(ID.a, 1)], facts({ state: MarketState.Open })).status).toBe(QuoteStatus.Ok);
  });

  it("V18 destination must be the market country", () => {
    expect(run([line(ID.a, 1)], facts(), "ES").blockers).toEqual([
      QuoteBlocker.DestinationNotServed,
    ]);
    expect(run([line(ID.a, 1)], facts(), "").blockers).toEqual([QuoteBlocker.DestinationNotServed]);
    expect(run([line(ID.a, 1)], facts(), " pt ").status).toBe(QuoteStatus.Ok);
  });

  it("V19 price currency must be the market currency", () => {
    const result = run([line(ID.m, 1)]);
    expect(result.blockers).toEqual([QuoteBlocker.PriceCurrencyMismatch]);
    expect(result.currency).toBe("EUR");
  });

  it("V20 tax is never zero: not modeled with null cents, total without tax", () => {
    for (const result of [run([line(ID.a, 1)]), run([line(ID.i, 1)]), run([])]) {
      expect(result.tax).toEqual({ status: QuoteTaxStatus.NotModeled, cents: null });
    }
    const ok = run([line(ID.a, 1)]);
    expect(ok.totalCents).toBe((ok.subtotalCents ?? 0) + (ok.shippingCents ?? 0));
    const withRule = run([line(ID.a, 1)], facts({ hasActiveTaxRule: true }));
    expect(withRule.blockers).toEqual([QuoteBlocker.TaxNotModeled]);
    expect(withRule.totalCents).toBeNull();
    expect(runPublic([line(ID.a, 1)], facts({ hasActiveTaxRule: true })).blockers).toEqual([
      PublicQuoteBlocker.Unavailable,
    ]);
  });

  it("V21 quantities", () => {
    const bad: [unknown, QuoteBlocker][] = [
      [0, QuoteBlocker.QuantityInvalid],
      [-1, QuoteBlocker.QuantityInvalid],
      [1.5, QuoteBlocker.QuantityInvalid],
      ["2", QuoteBlocker.QuantityInvalid],
      [null, QuoteBlocker.QuantityInvalid],
      [undefined, QuoteBlocker.QuantityInvalid],
      [true, QuoteBlocker.QuantityInvalid],
      [Number.NEGATIVE_INFINITY, QuoteBlocker.QuantityInvalid],
      [11, QuoteBlocker.QuantityTooLarge],
      [999, QuoteBlocker.QuantityTooLarge],
      [1000, QuoteBlocker.QuantityTooLarge],
      [1e30, QuoteBlocker.QuantityTooLarge],
      [Number.POSITIVE_INFINITY, QuoteBlocker.QuantityTooLarge],
    ];
    for (const [quantity, blocker] of bad) {
      const result = run([line(ID.a, quantity)]);
      expect(result.blockers).toEqual([blocker]);
      expect(result.lines[0]?.quantity).toBeNull();
      expect(result.lines[0]?.lineTotalCents).toBeNull();
      expect(result.totalCents).toBeNull();
    }
    expect(run([{ variantId: ID.a }]).blockers).toEqual([QuoteBlocker.QuantityInvalid]);
    expect(run([line(ID.a, 10)]).status).toBe(QuoteStatus.Ok);
    expect(run([line(ID.a, 1)]).status).toBe(QuoteStatus.Ok);
  });

  it("V22 overflow near 2^31 and the 1e8 price ceiling", () => {
    const edge = run([line(ID.h, 10), line(ID.q, 10), line(ID.g, 1)]);
    expect(edge.status).toBe(QuoteStatus.Ok);
    expect(edge.subtotalCents).toBe(2_000_008_647);
    expect(edge.shippingCents).toBe(147_475_000);
    expect(edge.totalCents).toBe(QUOTE_MAX_TOTAL_CENTS);

    const over = run([line(ID.h, 10), line(ID.q, 10), line(ID.g, 1), line(ID.b, 1)]);
    expect(over.blockers).toEqual([QuoteBlocker.TotalTooLarge]);
    expect(over.totalCents).toBeNull();
    expect(over.subtotalCents).toBe(2_000_010_042);

    expect(
      runPublic([line(ID.h, 10), line(ID.q, 10), line(ID.g, 1), line(ID.b, 1)]).blockers,
    ).toEqual([PublicQuoteBlocker.TotalTooLarge]);
  });

  it("V23 duplicate lines of the same variant are summed before the ceiling", () => {
    const summed = run([line(ID.a, 1), line(ID.a, 2)]);
    expect(summed.lines).toHaveLength(1);
    expect(summed.lines[0]?.quantity).toBe(3);
    expect(summed.totalCents).toBe(4218 + 1500);
    const upper = run([line(ID.a.toUpperCase(), 1), line(ID.a, 1)]);
    expect(upper.lines).toHaveLength(1);
    expect(upper.lines[0]?.variantId).toBe(ID.a);
    expect(upper.lines[0]?.quantity).toBe(2);
    expect(run([line(ID.a, 5), line(ID.a, 5)]).status).toBe(QuoteStatus.Ok);
    const tooMany = run([line(ID.a, 6), line(ID.a, 5)]);
    expect(tooMany.blockers).toEqual([QuoteBlocker.QuantityTooLarge]);
    expect(tooMany.lines[0]?.quantity).toBeNull();
    const poisoned = run([line(ID.a, 2), line(ID.a, 0)]);
    expect(poisoned.blockers).toEqual([QuoteBlocker.QuantityInvalid]);
    const order = run([line(ID.b, 1), line(ID.a, 1), line(ID.b, 1)]);
    expect(order.lines.map((l) => l.variantId)).toEqual([ID.b, ID.a]);
  });

  it("V24 empty list", () => {
    const result = run([]);
    expect(result.blockers).toEqual([QuoteBlocker.CartEmpty]);
    expect(result.lines).toEqual([]);
    expect(result.subtotalCents).toBe(0);
    expect(result.shippingCents).toBeNull();
    expect(result.totalCents).toBeNull();
    expect(run([], facts({ state: MarketState.Closed })).blockers).toEqual([
      QuoteBlocker.MarketNotOpen,
    ]);
  });

  it("V25 fields sent by the client are ignored", () => {
    const honest = run([line(ID.a, 1)]);
    const forged = run([
      {
        variantId: ID.a,
        quantity: 1,
        unitPriceCents: 1,
        price: 1,
        priceCents: 1,
        lineTotalCents: 1,
        shippingCents: 0,
        totalCents: 1,
        currency: "USD",
      },
    ]);
    expect(forged).toEqual(honest);
    expect(forged.totalCents).toBe(1906);
  });

  it("V26 several blockers are listed once, in order", () => {
    const result = run([line(ID.i, 1), line(ID.j, 1), line(ID.i, 1), line(ID.d, 1), line(ID.e, 1)]);
    expect(result.blockers).toEqual([
      QuoteBlocker.PriceUnavailable,
      QuoteBlocker.VariantNotSellable,
      QuoteBlocker.QuoteSandbox,
      QuoteBlocker.QuoteManual,
    ]);
    expect(result.lines).toHaveLength(4);
  });

  it("V27 payment methods are passed through only when the market is open", () => {
    const result = run([line(ID.a, 1)], facts({ paymentMethods: ["card", "mb_way"] }));
    expect(result.paymentMethods).toEqual(["card", "mb_way"]);
  });

  it("V28 the public answer hides every internal reason and every blocked amount", () => {
    const blockedCarts: unknown[][] = [
      [line(ID.d, 1)],
      [line(ID.e, 1)],
      [line(ID.f, 1)],
      [line(ID.l, 1)],
      [line(ID.k, 1)],
      [line(ID.i, 1)],
      [line(ID.j, 1)],
      [line(ID.m, 1)],
      [line(ID.a, 1), line(ID.k, 1), line(ID.i, 1)],
    ];
    for (const lines of blockedCarts) {
      const result = runPublic(lines);
      expect(result.status).toBe(QuoteStatus.Blocked);
      expect(result.blockers).toEqual([PublicQuoteBlocker.ItemUnavailable]);
      expect(result.subtotalCents).toBeNull();
      expect(result.shippingCents).toBeNull();
      expect(result.totalCents).toBeNull();
      expect(result.paymentMethods).toEqual([]);
      const text = JSON.stringify(result);
      for (const code of INTERNAL_CODES) expect(text).not.toContain(code);
      for (const entry of result.lines.filter((l) => l.status !== "ok")) {
        expect(entry.unitPriceCents).toBeNull();
        expect(entry.lineTotalCents).toBeNull();
      }
    }
    const mixed = runPublic([line(ID.a, 1), line(ID.k, 1)]);
    expect(mixed.lines[0]?.unitPriceCents).toBe(1406);
    expect(mixed.lines[1]?.status).toBe("item_unavailable");
    expect(runPublic([line(ID.a, 1)])).toMatchObject({
      status: "ok",
      blockers: [],
      subtotalCents: 1406,
      shippingCents: 500,
      totalCents: 1906,
      paymentMethods: ["card"],
    });
    expect(runPublic([line(ID.a, 1)], facts({ state: MarketState.Closed })).blockers).toEqual([
      PublicQuoteBlocker.MarketNotOpen,
    ]);
    expect(runPublic([line(ID.a, 1)], facts(), "ES").blockers).toEqual([
      PublicQuoteBlocker.DestinationNotServed,
    ]);
    expect(runPublic([line(ID.a, 11)]).blockers).toEqual([PublicQuoteBlocker.QuantityTooLarge]);
    expect(runPublic([line(ID.a, 0)]).blockers).toEqual([PublicQuoteBlocker.QuantityInvalid]);
    expect(runPublic([]).blockers).toEqual([PublicQuoteBlocker.CartEmpty]);
  });

  it("V29 limits: 20 lines accepted, 21 rejected, country up to 8, region up to 80", () => {
    const twenty = Array.from({ length: 20 }, () => line(ID.a, 1));
    const result = run(twenty);
    expect(result.blockers).toEqual([QuoteBlocker.QuantityTooLarge]);
    expect(() => run([...twenty, line(ID.a, 1)])).toThrow(QuoteInputError);
    expect(() => computeQuote(request([], "ABCDEFGHI"), facts())).toThrow(QuoteInputError);
    expect(computeQuote(request([line(ID.a, 1)], "ABCDEFGH"), facts()).blockers).toEqual([
      QuoteBlocker.DestinationNotServed,
    ]);
    expect(() => computeQuote(request([], "PT", "x".repeat(81)), facts())).toThrow(QuoteInputError);
    expect(computeQuote(request([line(ID.a, 1)], "PT", "x".repeat(80)), facts()).status).toBe(
      QuoteStatus.Ok,
    );
    expect(computeQuote(request([line(ID.a, 1)], "PT", " Lisboa "), facts()).status).toBe(
      QuoteStatus.Ok,
    );
  });

  it("V30 a missing per-unit shipping on an ok line is an internal block, never a silent total", () => {
    const broken: QuoteFacts = {
      ...facts(),
      variants: {
        [ID.a]: {
          activePrice: { cents: 1406, currency: "EUR" },
          sellable: true,
          economics: { status: EconomicsStatus.Ok, shippingChargedCents: null },
        },
      },
    };
    const result = computeQuote(request([line(ID.a, 1)]), broken);
    expect(result.blockers).toEqual([QuoteBlocker.ShippingRateMissing]);
    expect(result.totalCents).toBeNull();
  });
});

describe("shop_quote input handling", () => {
  it("rejects malformed input like the SQL does", () => {
    expect(() => run(null)).toThrow(QuoteInputError);
    expect(() => run({})).toThrow(QuoteInputError);
    expect(() => run(["x"])).toThrow(QuoteInputError);
    expect(() => run([null])).toThrow(QuoteInputError);
    expect(() => run([[]])).toThrow(QuoteInputError);
    expect(() => run([{ quantity: 1 }])).toThrow(QuoteInputError);
    expect(() => run([{ variantId: 5, quantity: 1 }])).toThrow(QuoteInputError);
    expect(() => run([{ variantId: "not-a-uuid", quantity: 1 }])).toThrow(QuoteInputError);
  });

  it("is deterministic and does not mutate its input", () => {
    const lines = [line(ID.a, 2), line(ID.b, 1)];
    const snapshot = JSON.stringify(lines);
    const first = run(lines);
    expect(run(lines)).toEqual(first);
    expect(JSON.stringify(lines)).toBe(snapshot);
  });

  it("normalizes lines in order of first appearance", () => {
    expect(normalizeQuoteLines([line(ID.b, 1), line(ID.a, 2)]).map((l) => l.variantId)).toEqual([
      ID.b,
      ID.a,
    ]);
  });
});

describe("shop_quote schemas and messages", () => {
  it("accepts every computed result as database output", () => {
    const samples: unknown[][] = [
      [line(ID.a, 1)],
      [line(ID.i, 1)],
      [line(ID.a, 0)],
      [],
      [line(ID.q, 10), line(ID.h, 10), line(ID.a, 1)],
    ];
    for (const sample of samples) {
      expect(quoteOutput.safeParse(run(sample)).success).toBe(true);
      expect(publicQuoteOutput.safeParse(runPublic(sample)).success).toBe(true);
    }
    const closed = facts({ state: MarketState.Closed });
    expect(quoteOutput.safeParse(run([line(ID.a, 1)], closed)).success).toBe(true);
    expect(publicQuoteOutput.safeParse(runPublic([line(ID.a, 1)], closed)).success).toBe(true);
  });

  it("the public schema refuses internal reasons", () => {
    const ok = runPublic([line(ID.a, 1)]);
    expect(publicQuoteOutput.safeParse({ ...ok, blockers: ["margin_below_minimum"] }).success).toBe(
      false,
    );
    expect(
      publicQuoteOutput.safeParse({
        ...ok,
        lines: [{ ...ok.lines[0], status: "quote_sandbox" }],
      }).success,
    ).toBe(false);
  });

  it("rejects a tax of zero and unknown values", () => {
    const ok = run([line(ID.a, 1)]);
    expect(quoteOutput.safeParse({ ...ok, tax: { status: "not_modeled", cents: 0 } }).success).toBe(
      false,
    );
    expect(quoteOutput.safeParse({ ...ok, blockers: ["nope"] }).success).toBe(false);
    expect(quoteOutput.safeParse({ ...ok, status: "maybe" }).success).toBe(false);
  });

  it("input carries no money and drops forged fields", () => {
    const parsed = quoteInput.parse({
      marketId: "b0000000-0000-4000-8000-000000000001",
      country: "pt",
      region: null,
      totalCents: 1,
      lines: [{ variantId: ID.a, quantity: 2, unitPriceCents: 1, price: 1 }],
    });
    expect(parsed).toEqual({
      marketId: "b0000000-0000-4000-8000-000000000001",
      country: "PT",
      region: null,
      lines: [{ variantId: ID.a, quantity: 2 }],
    });
    for (const quantity of [0, 11]) {
      expect(
        quoteInput.safeParse({
          marketId: "b0000000-0000-4000-8000-000000000001",
          country: "PT",
          region: null,
          lines: [{ variantId: ID.a, quantity }],
        }).success,
      ).toBe(false);
    }
  });

  it("has a customer message for every public code and none leaks internals", () => {
    for (const code of Object.values(PublicQuoteBlocker)) {
      const text = publicBlockerMessage(code, 10);
      expect(text.length).toBeGreaterThan(0);
      expect(publicQuoteBlockerLabels[code]).not.toMatch(
        /margem|custo|cotação|sandbox|frete mínimo|manual|taxa/i,
      );
    }
    expect(publicBlockerMessage(PublicQuoteBlocker.QuantityTooLarge, 10)).toBe(
      "Máximo de 10 unidades por item.",
    );
    expect(publicBlockerMessage(PublicQuoteBlocker.ItemUnavailable, 10)).toBe(
      "Este item não está disponível no momento.",
    );
    expect(publicBlockerMessage(PublicQuoteBlocker.DestinationNotServed, 10)).toBe(
      "A loja ainda não envia para o seu país.",
    );
    expect(publicBlockerMessage(PublicQuoteBlocker.Unavailable, 10)).toBe(
      "Indisponível no momento. Tente novamente mais tarde.",
    );
  });

  it("maps every economics status to a line status", () => {
    for (const status of Object.values(EconomicsStatus)) {
      const result = computeQuote(request([line(ID.a, 1)]), {
        market: market(),
        quotedAt: QUOTED_AT,
        variants: { [ID.a]: variant(1406, { status, shippingChargedCents: 500 }) },
      });
      expect(result.lines[0]?.status).toBeDefined();
      expect(result.status === QuoteStatus.Ok).toBe(status === EconomicsStatus.Ok);
      const publicResult = computePublicQuote(request([line(ID.a, 1)]), {
        market: market(),
        quotedAt: QUOTED_AT,
        variants: { [ID.a]: variant(1406, { status, shippingChargedCents: 500 }) },
      });
      expect(publicResult.status).toBe(result.status);
    }
  });
});
