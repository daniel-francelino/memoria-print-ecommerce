import type { EconomicsStatus, PriceEvent, PriceState } from "@/lib/shared/markets/pricing-types";
import type { MarketState } from "@/lib/shared/markets/types";

export type MarketEconomicsView = {
  status: EconomicsStatus;
  currency: string;
  priceCents: number | null;
  totalCents: number | null;
  productCents: number | null;
  shippingCents: number | null;
  shippingMode: string;
  shippingChargedCents: number | null;
  shippingRateCents: number | null;
  costCents: number | null;
  taxStatus: string;
  feeCents: number | null;
  feeMethod: string | null;
  marginRequiredCents: number | null;
  marginCents: number | null;
  minPriceCents: number | null;
  shortfallCents: number | null;
  quoteEnvironment: string | null;
  quoteSource: string | null;
};

export type MarketPriceView = {
  id: string;
  state: PriceState;
  priceCents: number;
  currency: string;
  version: number;
  activatedAt: string | null;
  updatedAt: string;
};

export type VariantMarketPriceRow = {
  marketId: string;
  countryCode: string;
  name: string;
  state: MarketState;
  currency: string;
  active: MarketPriceView | null;
  draft: MarketPriceView | null;
  economics: MarketEconomicsView | null;
};

export type MarketPriceLogView = {
  id: number;
  marketId: string;
  event: PriceEvent;
  priceCents: number;
  previousPriceCents: number | null;
  currency: string;
  createdAt: string;
};

export type VariantMarketPricing = {
  variantId: string;
  canSeeEconomics: boolean;
  markets: VariantMarketPriceRow[];
  history: MarketPriceLogView[];
};

export type VariantQuoteDetail = {
  id: number;
  provider: string;
  country: string;
  currency: string;
  productCents: number | null;
  shippingCents: number | null;
  environment: string;
  source: string;
  shipmentMethod: string | null;
  etaMinDays: number | null;
  etaMaxDays: number | null;
  quotedAt: string;
  validUntil: string | null;
};
