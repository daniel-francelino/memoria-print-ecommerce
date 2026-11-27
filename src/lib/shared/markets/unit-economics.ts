import {
  EconomicsStatus,
  QuoteEnvironment,
  QuoteSource,
  TaxStatus,
} from "@/lib/shared/markets/pricing-types";
import { MarginKind, ShippingMode } from "@/lib/shared/markets/types";

const BPS = 10000;
const SCAN_STEPS = 1100;
const MIN_DENOMINATOR = 100;
export const PRICE_LIMIT_CENTS = 100_000_000;

export type EconomicsQuote = {
  productCents: number | null;
  shippingCents: number | null;
  currency: string;
  environment: QuoteEnvironment;
  source: QuoteSource;
  ageSeconds: number;
  quotedAt: number;
  id: number;
};

export type EconomicsMethod = {
  code: string;
  feeBps: number | null;
  feeFixedCents: number | null;
  feeCurrency: string | null;
};

export type EconomicsInput = {
  marketCurrency: string;
  shippingMode: ShippingMode | null;
  flatRatesCents: readonly number[];
  priceCents: number | null;
  strict: boolean;
  maxAgeSeconds: number | null;
  quotes: readonly EconomicsQuote[];
  minMargin: { kind: MarginKind; value: number } | null;
  methods: readonly EconomicsMethod[];
};

export type Economics = {
  status: EconomicsStatus;
  currency: string;
  priceCents: number | null;
  totalCents: number | null;
  productCents: number | null;
  shippingCents: number | null;
  shippingMode: ShippingMode;
  shippingChargedCents: number | null;
  shippingRateCents: number | null;
  costCents: number | null;
  taxStatus: TaxStatus;
  taxCents: null;
  feeCents: number | null;
  feeMethod: string | null;
  marginRequiredCents: number | null;
  marginCents: number | null;
  minPriceCents: number | null;
  shortfallCents: number | null;
};

type PricedMethod = { code: string; feeBps: number; feeFixedCents: number };

export function feeCents(totalCents: number, feeBps: number, feeFixedCents: number): number {
  return Math.floor((totalCents * feeBps + 5000) / BPS) + feeFixedCents;
}

export function marginRequiredCents(priceCents: number, kind: MarginKind, value: number): number {
  return kind === MarginKind.PercentBps ? Math.floor((priceCents * value + 9999) / BPS) : value;
}

export function priceMeets(
  priceCents: number,
  shippingChargedCents: number,
  costCents: number,
  margin: { kind: MarginKind; value: number },
  method: { feeBps: number; feeFixedCents: number },
): boolean {
  return (
    priceCents -
      costCents -
      feeCents(priceCents + shippingChargedCents, method.feeBps, method.feeFixedCents) >=
    marginRequiredCents(priceCents, margin.kind, margin.value)
  );
}

function isPriced(method: EconomicsMethod, currency: string): boolean {
  return method.feeBps !== null && method.feeFixedCents !== null && method.feeCurrency === currency;
}

function strictBlocker(input: EconomicsInput): EconomicsStatus | null {
  if (!input.strict) return null;
  const maxAge = input.maxAgeSeconds;
  if (input.quotes.some((q) => q.environment === QuoteEnvironment.Sandbox)) {
    return EconomicsStatus.QuoteSandbox;
  }
  if (input.quotes.some((q) => q.source === QuoteSource.Manual)) return EconomicsStatus.QuoteManual;
  if (maxAge !== null && input.quotes.some((q) => q.ageSeconds > maxAge)) {
    return EconomicsStatus.QuoteStale;
  }
  return null;
}

export function unitEconomics(input: EconomicsInput): Economics {
  const { marketCurrency: currency, priceCents, minMargin } = input;
  const flat = input.shippingMode === ShippingMode.FlatZone;
  const result: Economics = {
    status: EconomicsStatus.Ok,
    currency,
    priceCents,
    totalCents: null,
    productCents: null,
    shippingCents: null,
    shippingMode: flat ? ShippingMode.FlatZone : ShippingMode.Quoted,
    shippingChargedCents: null,
    shippingRateCents: null,
    costCents: null,
    taxStatus: TaxStatus.NotModeled,
    taxCents: null,
    feeCents: null,
    feeMethod: null,
    marginRequiredCents: null,
    marginCents: null,
    minPriceCents: null,
    shortfallCents: null,
  };
  const finish = (status: EconomicsStatus, extra: Partial<Economics> = {}): Economics => {
    const merged = { ...result, ...extra, status };
    const total =
      merged.priceCents !== null && merged.shippingChargedCents !== null
        ? merged.priceCents + merged.shippingChargedCents
        : null;
    return { ...merged, totalCents: total };
  };

  if (
    input.quotes.length === 0 ||
    input.quotes.some((q) => q.productCents === null || q.shippingCents === null)
  ) {
    return finish(EconomicsStatus.CostUnknown);
  }
  const ordered = [...input.quotes].sort(
    (a, b) =>
      (b.productCents ?? 0) +
        (b.shippingCents ?? 0) -
        ((a.productCents ?? 0) + (a.shippingCents ?? 0)) ||
      b.quotedAt - a.quotedAt ||
      b.id - a.id,
  );
  const worst = ordered[0];
  if (!worst || worst.productCents === null || worst.shippingCents === null) {
    return finish(EconomicsStatus.CostUnknown);
  }
  const product = worst.productCents;
  const shipping = worst.shippingCents;
  result.productCents = product;
  result.shippingCents = shipping;

  if (input.quotes.some((q) => q.currency !== currency)) {
    return finish(EconomicsStatus.CurrencyMismatch);
  }
  const blocker = strictBlocker(input);
  if (blocker) return finish(blocker);
  if (minMargin === null) return finish(EconomicsStatus.MarginUnset);

  const flatMissing = flat && input.flatRatesCents.length === 0;
  if (flatMissing) return finish(EconomicsStatus.ShippingUnset, { shippingChargedCents: 0 });
  const charged = flat ? 0 : shipping;
  const cost = flat ? product + shipping : product;
  result.shippingRateCents = flat ? Math.max(...input.flatRatesCents) : null;
  result.shippingChargedCents = charged;
  result.costCents = cost;

  if (input.methods.length === 0) return finish(EconomicsStatus.PaymentMethodMissing);
  if (!input.methods.every((method) => isPriced(method, currency))) {
    return finish(EconomicsStatus.FeeUnknown);
  }
  const priced: PricedMethod[] = input.methods.map((method) => ({
    code: method.code,
    feeBps: method.feeBps ?? 0,
    feeFixedCents: method.feeFixedCents ?? 0,
  }));

  const pct = minMargin.kind === MarginKind.PercentBps ? minMargin.value : 0;
  const abs = minMargin.kind === MarginKind.AbsoluteCents ? minMargin.value : 0;
  let start = 1;
  for (const method of priced) {
    const den = BPS - method.feeBps - pct;
    if (den <= MIN_DENOMINATOR) return finish(EconomicsStatus.Impossible);
    const slack = Math.floor((5000 + den - 1) / den);
    const closed = Math.floor(
      ((cost + method.feeFixedCents + abs) * BPS + method.feeBps * charged + den - 1) / den,
    );
    if (closed > PRICE_LIMIT_CENTS) return finish(EconomicsStatus.Impossible);
    start = Math.max(start, closed - slack - 1);
  }

  let min: number | null = null;
  const last = Math.min(start + SCAN_STEPS, PRICE_LIMIT_CENTS);
  for (let tryPrice = start; tryPrice <= last; tryPrice += 1) {
    if (priced.every((method) => priceMeets(tryPrice, charged, cost, minMargin, method))) {
      min = tryPrice;
      break;
    }
  }
  if (min === null) return finish(EconomicsStatus.Impossible);
  result.minPriceCents = min;

  if (priceCents === null) return finish(EconomicsStatus.PriceUnknown);

  const fees = priced
    .map((method) => ({
      code: method.code,
      fee: feeCents(priceCents + charged, method.feeBps, method.feeFixedCents),
    }))
    .sort((a, b) => b.fee - a.fee || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  const dearest = fees[0];
  if (!dearest) return finish(EconomicsStatus.PaymentMethodMissing);
  const filled: Partial<Economics> = {
    feeCents: dearest.fee,
    feeMethod: dearest.code,
    marginRequiredCents: marginRequiredCents(priceCents, minMargin.kind, minMargin.value),
    marginCents: priceCents - cost - dearest.fee,
  };

  if (priced.every((method) => priceMeets(priceCents, charged, cost, minMargin, method))) {
    return finish(EconomicsStatus.Ok, { ...filled, shortfallCents: 0 });
  }
  return finish(EconomicsStatus.BelowMinimum, {
    ...filled,
    shortfallCents: Math.max(min - priceCents, 1),
  });
}

export function parseMarginShortfall(raw: string): {
  shortfallCents: number;
  minPriceCents: number;
  currency: string;
} | null {
  const match = /shortfall_cents=(\d+) min_price_cents=(\d+) currency=([A-Z]{3})/.exec(raw);
  const [, shortfall, minPrice, currency] = match ?? [];
  if (shortfall === undefined || minPrice === undefined || currency === undefined) return null;
  return { shortfallCents: Number(shortfall), minPriceCents: Number(minPrice), currency };
}
