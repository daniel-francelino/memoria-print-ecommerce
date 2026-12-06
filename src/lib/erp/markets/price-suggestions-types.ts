export const SuggestionStatus = {
  Ok: "ok",
  BelowMinimum: "below_minimum",
  CostUnknown: "cost_unknown",
  FxRateMissing: "fx_rate_missing",
  FxBufferUnknown: "fx_buffer_unknown",
  CurrencyNotReleased: "currency_not_released",
} as const;
export type SuggestionStatus = (typeof SuggestionStatus)[keyof typeof SuggestionStatus];

export const DriftBand = {
  Ok: "ok",
  Warning: "warning",
  Blocked: "blocked",
  Unknown: "unknown",
} as const;
export type DriftBand = (typeof DriftBand)[keyof typeof DriftBand];

export type PriceSuggestionRow = {
  variantId: string;
  sku: string;
  productName: string;
  eurPriceCents: number;
  currentPriceId: string | null;
  currentState: string | null;
  currentPriceCents: number | null;
  currentVersion: number | null;
  suggestedPriceCents: number | null;
  minPriceCents: number | null;
  shortfallCents: number | null;
  status: string;
  differs: boolean;
  fxAsOf: string | null;
};

export type PriceSuggestions = {
  currency: string;
  endingCents: number;
  rows: PriceSuggestionRow[];
};

export type PriceDriftRow = {
  priceId: string;
  variantId: string;
  sku: string;
  productName: string;
  priceCents: number;
  band: string;
  status: string;
  marginCents: number | null;
  marginRequiredCents: number | null;
  minPriceCents: number | null;
  shortfallCents: number | null;
  suggestedPriceCents: number | null;
  fxAsOf: string | null;
};

export type PriceDrift = {
  currency: string;
  warningBps: number;
  rows: PriceDriftRow[];
};

export type SaveDraftsOutcome = {
  variantId: string;
  ok: boolean;
  message: string | null;
};
