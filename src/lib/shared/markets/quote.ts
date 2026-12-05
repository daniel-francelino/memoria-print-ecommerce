import { EconomicsStatus } from "@/lib/shared/markets/pricing-types";
import {
  PublicLineStatus,
  PublicQuoteBlocker,
  QUOTE_COUNTRY_MAX,
  QUOTE_MAX_LINES,
  QUOTE_MAX_QUANTITY,
  QUOTE_MAX_TOTAL_CENTS,
  QUOTE_REGION_MAX,
  QuoteBlocker,
  QuoteLineStatus,
  QuoteShippingStatus,
  QuoteStatus,
  QuoteTaxStatus,
  type PublicQuote,
  type PublicQuoteLine,
  type Quote,
  type QuoteLine,
} from "@/lib/shared/markets/quote-types";
import { SELLING_MARKET_STATES, ShippingMode, type MarketState } from "@/lib/shared/markets/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const QUOTE_INPUT_INVALID = "quote_input_invalid";

export class QuoteInputError extends Error {
  constructor() {
    super(QUOTE_INPUT_INVALID);
    this.name = "QuoteInputError";
  }
}

export type QuoteMarketFacts = {
  state: MarketState;
  country: string;
  currency: string;
  shippingMode: ShippingMode | null;
  paymentMethods: readonly string[];
  hasActiveTaxRule: boolean;
};

export type QuoteVariantFacts = {
  activePrice: { cents: number; currency: string } | null;
  sellable: boolean;
  economics: { status: EconomicsStatus; shippingChargedCents: number | null };
};

export type QuoteFacts = {
  market: QuoteMarketFacts | null;
  variants: Readonly<Record<string, QuoteVariantFacts>>;
  quotedAt: string;
};

export type QuoteRequest = {
  country: string | null;
  region: string | null;
  lines: unknown;
};

type MergedLine = { variantId: string; quantity: number | null; bad: QuoteLineStatus | null };

const economicsBlockers: Record<EconomicsStatus, QuoteLineStatus> = {
  [EconomicsStatus.Ok]: QuoteLineStatus.Ok,
  [EconomicsStatus.BelowMinimum]: QuoteLineStatus.MarginBelowMinimum,
  [EconomicsStatus.PriceUnknown]: QuoteLineStatus.PriceUnavailable,
  [EconomicsStatus.CostUnknown]: QuoteLineStatus.CostUnknown,
  [EconomicsStatus.CurrencyMismatch]: QuoteLineStatus.CostCurrencyMismatch,
  [EconomicsStatus.QuoteSandbox]: QuoteLineStatus.QuoteSandbox,
  [EconomicsStatus.QuoteManual]: QuoteLineStatus.QuoteManual,
  [EconomicsStatus.QuoteStale]: QuoteLineStatus.QuoteStale,
  [EconomicsStatus.ShippingUnset]: QuoteLineStatus.ShippingRateMissing,
  [EconomicsStatus.MarginUnset]: QuoteLineStatus.MarginUnset,
  [EconomicsStatus.PaymentMethodMissing]: QuoteLineStatus.PaymentMethodMissing,
  [EconomicsStatus.FeeUnknown]: QuoteLineStatus.PaymentFeeUnknown,
  [EconomicsStatus.Impossible]: QuoteLineStatus.MarginImpossible,
};

const publicBlockers: Record<QuoteBlocker, PublicQuoteBlocker> = {
  [QuoteBlocker.MarketNotOpen]: PublicQuoteBlocker.MarketNotOpen,
  [QuoteBlocker.DestinationNotServed]: PublicQuoteBlocker.DestinationNotServed,
  [QuoteBlocker.CartEmpty]: PublicQuoteBlocker.CartEmpty,
  [QuoteBlocker.QuantityInvalid]: PublicQuoteBlocker.QuantityInvalid,
  [QuoteBlocker.QuantityTooLarge]: PublicQuoteBlocker.QuantityTooLarge,
  [QuoteBlocker.TotalTooLarge]: PublicQuoteBlocker.TotalTooLarge,
  [QuoteBlocker.TaxNotModeled]: PublicQuoteBlocker.Unavailable,
  [QuoteBlocker.PriceUnavailable]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.PriceCurrencyMismatch]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.VariantNotSellable]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.CostUnknown]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.CostCurrencyMismatch]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.QuoteSandbox]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.QuoteManual]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.QuoteStale]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.ShippingRateMissing]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.MarginUnset]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.MarginImpossible]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.MarginBelowMinimum]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.PaymentMethodMissing]: PublicQuoteBlocker.ItemUnavailable,
  [QuoteBlocker.PaymentFeeUnknown]: PublicQuoteBlocker.ItemUnavailable,
};

const SPACES_AT_EDGES = /^ +| +$/g;

const trimSpaces = (value: string | null): string => (value ?? "").replace(SPACES_AT_EDGES, "");

const codePoints = (value: string): number => [...value].length;

function toBlocker(status: QuoteLineStatus): QuoteBlocker | null {
  return Object.values(QuoteBlocker).find((blocker) => blocker === status) ?? null;
}

function classifyQuantity(raw: unknown): { qty: number | null; bad: QuoteLineStatus | null } {
  if (typeof raw !== "number" || Number.isNaN(raw)) {
    return { qty: null, bad: QuoteLineStatus.QuantityInvalid };
  }
  if (raw === Number.POSITIVE_INFINITY) return { qty: null, bad: QuoteLineStatus.QuantityTooLarge };
  if (!Number.isInteger(raw) || raw < 1) return { qty: null, bad: QuoteLineStatus.QuantityInvalid };
  if (raw > QUOTE_MAX_QUANTITY) return { qty: null, bad: QuoteLineStatus.QuantityTooLarge };
  return { qty: raw, bad: null };
}

export function normalizeQuoteLines(raw: unknown): MergedLine[] {
  if (!Array.isArray(raw) || raw.length > QUOTE_MAX_LINES) throw new QuoteInputError();
  const entries: readonly unknown[] = raw;
  const merged = new Map<string, { sum: number; bad: QuoteLineStatus | null }>();
  for (const entry of entries) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      throw new QuoteInputError();
    }
    const record = entry as Record<string, unknown>;
    const id = record["variantId"];
    if (typeof id !== "string" || !UUID.test(id)) throw new QuoteInputError();
    const key = id.toLowerCase();
    const { qty, bad } = classifyQuantity(record["quantity"]);
    const current = merged.get(key) ?? { sum: 0, bad: null };
    merged.set(key, {
      sum: bad === null && qty !== null ? current.sum + qty : current.sum,
      bad: current.bad ?? bad,
    });
  }
  return [...merged.entries()].map(([variantId, value]) => ({
    variantId,
    quantity:
      value.bad === null && value.sum >= 1 && value.sum <= QUOTE_MAX_QUANTITY ? value.sum : null,
    bad: value.bad,
  }));
}

function addBlocker(blockers: QuoteBlocker[], key: QuoteBlocker): void {
  if (!blockers.includes(key)) blockers.push(key);
}

type LineEvaluation = {
  status: QuoteLineStatus;
  unit: number | null;
  lineTotal: number | null;
  shipping: number;
};

function evaluateLine(
  item: MergedLine,
  market: QuoteMarketFacts,
  variants: QuoteFacts["variants"],
): LineEvaluation {
  const rejected = (status: QuoteLineStatus): LineEvaluation => ({
    status,
    unit: null,
    lineTotal: null,
    shipping: 0,
  });
  if (item.bad !== null) return rejected(item.bad);
  if (item.quantity === null) return rejected(QuoteLineStatus.QuantityTooLarge);
  const variant = variants[item.variantId];
  const price = variant?.activePrice ?? null;
  if (variant === undefined || price === null) return rejected(QuoteLineStatus.PriceUnavailable);
  if (price.currency !== market.currency) return rejected(QuoteLineStatus.PriceCurrencyMismatch);
  const priced = { unit: price.cents, lineTotal: price.cents * item.quantity };
  if (!variant.sellable) {
    return { ...priced, status: QuoteLineStatus.VariantNotSellable, shipping: 0 };
  }
  const status = economicsBlockers[variant.economics.status];
  const perUnit = variant.economics.shippingChargedCents;
  if (status === QuoteLineStatus.Ok && perUnit === null) {
    return { ...priced, status: QuoteLineStatus.ShippingRateMissing, shipping: 0 };
  }
  return {
    ...priced,
    status,
    shipping: status === QuoteLineStatus.Ok ? (perUnit ?? 0) * item.quantity : 0,
  };
}

function gateOf(market: QuoteMarketFacts | null, country: string): QuoteBlocker | null {
  if (market === null || !SELLING_MARKET_STATES.includes(market.state)) {
    return QuoteBlocker.MarketNotOpen;
  }
  return country === market.country ? null : QuoteBlocker.DestinationNotServed;
}

export function computeQuote(request: QuoteRequest, facts: QuoteFacts): Quote {
  const country = trimSpaces(request.country).toUpperCase();
  const region = trimSpaces(request.region);
  if (
    !Array.isArray(request.lines) ||
    codePoints(country) > QUOTE_COUNTRY_MAX ||
    codePoints(region) > QUOTE_REGION_MAX
  ) {
    throw new QuoteInputError();
  }
  const merged = normalizeQuoteLines(request.lines);
  const empty = request.lines.length === 0;
  const market = facts.market;
  const gate = gateOf(market, country);
  const open = gate === null && market !== null ? market : null;

  const blockers: QuoteBlocker[] = [];
  if (gate !== null) addBlocker(blockers, gate);
  else if (empty) addBlocker(blockers, QuoteBlocker.CartEmpty);
  const flat =
    open !== null && (open.shippingMode ?? ShippingMode.Quoted) === ShippingMode.FlatZone;

  const lines: QuoteLine[] = [];
  let subtotal = 0;
  let subtotalOk = true;
  let shipping = 0;
  let shippingOk = true;

  for (const item of merged) {
    const evaluated: LineEvaluation =
      open === null
        ? { status: QuoteLineStatus.NotEvaluated, unit: null, lineTotal: null, shipping: 0 }
        : evaluateLine(item, open, facts.variants);
    subtotalOk = subtotalOk && evaluated.lineTotal !== null;
    subtotal += evaluated.lineTotal ?? 0;
    shipping += evaluated.shipping;
    shippingOk = shippingOk && evaluated.status === QuoteLineStatus.Ok;
    const blocker = toBlocker(evaluated.status);
    if (open !== null && blocker !== null) addBlocker(blockers, blocker);
    lines.push({
      variantId: item.variantId,
      quantity: item.quantity,
      unitPriceCents: evaluated.unit,
      lineTotalCents: evaluated.lineTotal,
      status: evaluated.status,
    });
  }

  if (open !== null && open.hasActiveTaxRule) addBlocker(blockers, QuoteBlocker.TaxNotModeled);

  const chargeable = open !== null && !empty && shippingOk;
  let shippingStatus: QuoteShippingStatus = QuoteShippingStatus.Unavailable;
  if (chargeable) {
    shippingStatus = flat ? QuoteShippingStatus.Included : QuoteShippingStatus.Charged;
  }
  const total = subtotal + shipping;
  if (blockers.length === 0 && total > QUOTE_MAX_TOTAL_CENTS) {
    addBlocker(blockers, QuoteBlocker.TotalTooLarge);
  }

  return {
    status: blockers.length === 0 ? QuoteStatus.Ok : QuoteStatus.Blocked,
    blockers,
    maxQuantityPerItem: QUOTE_MAX_QUANTITY,
    currency: open === null ? null : open.currency,
    lines,
    subtotalCents: open !== null && subtotalOk ? subtotal : null,
    shippingStatus,
    shippingCents: chargeable ? shipping : null,
    tax: { status: QuoteTaxStatus.NotModeled, cents: null },
    totalCents: blockers.length === 0 ? total : null,
    paymentMethods: open === null ? [] : [...open.paymentMethods],
    quotedAt: facts.quotedAt,
  };
}

function publicLineStatus(status: QuoteLineStatus): PublicLineStatus {
  if (status === QuoteLineStatus.Ok) return PublicLineStatus.Ok;
  if (status === QuoteLineStatus.NotEvaluated) return PublicLineStatus.NotEvaluated;
  if (status === QuoteLineStatus.QuantityInvalid) return PublicLineStatus.QuantityInvalid;
  if (status === QuoteLineStatus.QuantityTooLarge) return PublicLineStatus.QuantityTooLarge;
  return PublicLineStatus.ItemUnavailable;
}

function publicLine(line: QuoteLine): PublicQuoteLine {
  const keep = line.status === QuoteLineStatus.Ok;
  return {
    variantId: line.variantId,
    quantity: line.quantity,
    unitPriceCents: keep ? line.unitPriceCents : null,
    lineTotalCents: keep ? line.lineTotalCents : null,
    status: publicLineStatus(line.status),
  };
}

export function toPublicQuote(quote: Quote): PublicQuote {
  const ok = quote.status === QuoteStatus.Ok;
  const blockers: PublicQuoteBlocker[] = [];
  for (const blocker of quote.blockers) {
    const code = publicBlockers[blocker];
    if (!blockers.includes(code)) blockers.push(code);
  }
  return {
    status: quote.status,
    blockers,
    maxQuantityPerItem: quote.maxQuantityPerItem,
    currency: quote.currency,
    lines: quote.lines.map(publicLine),
    subtotalCents: ok ? quote.subtotalCents : null,
    shippingStatus: ok ? quote.shippingStatus : QuoteShippingStatus.Unavailable,
    shippingCents: ok ? quote.shippingCents : null,
    tax: quote.tax,
    totalCents: ok ? quote.totalCents : null,
    paymentMethods: ok ? [...quote.paymentMethods] : [],
    quotedAt: quote.quotedAt,
  };
}

export function computePublicQuote(request: QuoteRequest, facts: QuoteFacts): PublicQuote {
  return toPublicQuote(computeQuote(request, facts));
}

export type VariantSellabilityFacts = {
  external: boolean;
  variantActive: boolean;
  productActive: boolean;
  linkVerified: boolean;
  destinationVerified: boolean;
  providerProduction: boolean;
};

export function variantSellable(facts: VariantSellabilityFacts): boolean {
  return (
    facts.external &&
    facts.variantActive &&
    facts.productActive &&
    facts.linkVerified &&
    facts.destinationVerified &&
    facts.providerProduction
  );
}
