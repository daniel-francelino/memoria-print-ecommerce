export const FX_MICRO_SCALE = 1_000_000;
export const FX_MICRO_DIGITS = 6;

export type FxRateQuery = {
  base: string;
  quotes: readonly string[];
};

export type FxRate = {
  base: string;
  quote: string;
  rateMicro: number;
};

export type FxRateBatch = {
  source: string;
  asOf: string;
  rates: FxRate[];
  missing: string[];
};

export interface FxRateProvider {
  readonly code: string;
  fetchRates(query: FxRateQuery, signal?: AbortSignal): Promise<FxRateBatch>;
}
