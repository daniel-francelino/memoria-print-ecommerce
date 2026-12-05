import type { ValueOf } from "@/lib/shared/enums";
import { isSellingState } from "@/lib/shared/markets/rules";
import type { MarketState } from "@/lib/shared/markets/types";
import { PodDestinationStatus, PodEnvironment, PodLinkStatus } from "@/lib/erp/pod/types";

export const PodReadinessGap = {
  SupplyNotExternal: "supply_not_external",
  ProviderInactive: "provider_inactive",
  ProviderNotProduction: "provider_not_production",
  LinkMissing: "link_missing",
  LinkNotVerified: "link_not_verified",
  DestinationNotVerified: "destination_not_verified",
  QuoteMissing: "quote_missing",
  QuoteExpired: "quote_expired",
  QuoteCostPending: "quote_cost_pending",
  CurrencyMismatch: "currency_mismatch",
  MarketNotOpen: "market_not_open",
} as const;
export type PodReadinessGap = ValueOf<typeof PodReadinessGap>;

export const podReadinessGapLabels: Record<PodReadinessGap, string> = {
  [PodReadinessGap.SupplyNotExternal]: "A variação não é de produção externa.",
  [PodReadinessGap.ProviderInactive]: "O fornecedor está inativo.",
  [PodReadinessGap.ProviderNotProduction]: "O fornecedor ainda não está em produção.",
  [PodReadinessGap.LinkMissing]: "A variação não tem vínculo com o fornecedor.",
  [PodReadinessGap.LinkNotVerified]: "O vínculo ainda não foi verificado.",
  [PodReadinessGap.DestinationNotVerified]: "O destino ainda não foi verificado.",
  [PodReadinessGap.QuoteMissing]: "Não há cotação de custo para este destino.",
  [PodReadinessGap.QuoteExpired]: "A cotação de custo venceu.",
  [PodReadinessGap.QuoteCostPending]: "Custo por apurar.",
  [PodReadinessGap.CurrencyMismatch]: "A moeda da cotação difere da moeda do mercado.",
  [PodReadinessGap.MarketNotOpen]: "A loja não está aberta neste país.",
};

export type ReadinessProvider = { active: boolean; environment: string };
export type ReadinessLink = { status: string; provider: string };
export type ReadinessDestination = { country: string; status: string };
export type ReadinessQuote = {
  country: string;
  currency: string;
  productCents: number | null;
  shippingCents: number | null;
  validUntil: string | null;
};
export type ReadinessMarket = { country: string; state: string; currency: string };

export type ReadinessSnapshot = {
  supply: string;
  link: ReadinessLink | null;
  provider: ReadinessProvider | null;
  destinations: readonly ReadinessDestination[];
  quotes: readonly ReadinessQuote[];
  markets: readonly ReadinessMarket[];
};

export type PodCountryCost = { currency: string; totalCents: number };

export type PodCountryReadiness = {
  country: string;
  ready: boolean;
  gaps: PodReadinessGap[];
  cost: PodCountryCost | null;
};

const isLive = (quote: ReadinessQuote, nowMs: number) =>
  quote.validUntil === null || Date.parse(quote.validUntil) > nowMs;

const isCosted = (quote: ReadinessQuote) =>
  quote.productCents !== null && quote.shippingCents !== null;

const totalOf = (quote: ReadinessQuote) => (quote.productCents ?? 0) + (quote.shippingCents ?? 0);

function providerGaps(snapshot: ReadinessSnapshot): PodReadinessGap[] {
  if (!snapshot.provider || !snapshot.provider.active) return [PodReadinessGap.ProviderInactive];
  if (snapshot.provider.environment !== PodEnvironment.Production) {
    return [PodReadinessGap.ProviderNotProduction];
  }
  return [];
}

function linkGaps(
  snapshot: ReadinessSnapshot,
  link: ReadinessLink | null,
  country: string,
): PodReadinessGap[] {
  if (!link) return [PodReadinessGap.LinkMissing];
  const gaps = providerGaps(snapshot);
  if (link.status !== PodLinkStatus.Verified) gaps.push(PodReadinessGap.LinkNotVerified);
  const destination = snapshot.destinations.find((item) => item.country === country);
  if (!destination || destination.status !== PodDestinationStatus.Verified) {
    gaps.push(PodReadinessGap.DestinationNotVerified);
  }
  return gaps;
}

type QuoteVerdict = { gap: PodReadinessGap | null; cost: PodCountryCost | null };

function quoteVerdict(
  quotes: readonly ReadinessQuote[],
  market: ReadinessMarket | null,
  nowMs: number,
): QuoteVerdict {
  if (quotes.length === 0) return { gap: PodReadinessGap.QuoteMissing, cost: null };
  const live = quotes.filter((item) => isLive(item, nowMs));
  if (live.length === 0) return { gap: PodReadinessGap.QuoteExpired, cost: null };
  const costed = live.filter(isCosted);
  if (costed.length === 0) return { gap: PodReadinessGap.QuoteCostPending, cost: null };
  if (!market) return { gap: null, cost: null };
  const matching = costed.filter((item) => item.currency === market.currency);
  if (matching.length === 0) return { gap: PodReadinessGap.CurrencyMismatch, cost: null };
  const worst = matching.reduce((top, item) => (totalOf(item) > totalOf(top) ? item : top));
  return { gap: null, cost: { currency: worst.currency, totalCents: totalOf(worst) } };
}

export function evaluateCountryReadiness(
  snapshot: ReadinessSnapshot,
  country: string,
  now: Date,
): PodCountryReadiness {
  const link =
    snapshot.link && snapshot.link.status !== PodLinkStatus.Retired ? snapshot.link : null;
  const market = snapshot.markets.find((item) => item.country === country) ?? null;
  const verdict = quoteVerdict(
    snapshot.quotes.filter((item) => item.country === country),
    market,
    now.getTime(),
  );

  const gaps: PodReadinessGap[] = [];
  if (snapshot.supply !== "external") gaps.push(PodReadinessGap.SupplyNotExternal);
  gaps.push(...linkGaps(snapshot, link, country));
  if (!market || !isSellingState(market.state as MarketState)) {
    gaps.push(PodReadinessGap.MarketNotOpen);
  }
  if (verdict.gap) gaps.push(verdict.gap);

  return {
    country,
    ready: gaps.length === 0,
    gaps,
    cost: gaps.length === 0 ? verdict.cost : null,
  };
}

export function evaluateVariantReadiness(
  snapshot: ReadinessSnapshot,
  now: Date,
): PodCountryReadiness[] {
  const countries = [...new Set(snapshot.markets.map((item) => item.country))].sort();
  return countries.map((country) => evaluateCountryReadiness(snapshot, country, now));
}
