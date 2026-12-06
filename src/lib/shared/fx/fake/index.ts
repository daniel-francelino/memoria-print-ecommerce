import { FxError, FxErrorCode } from "@/lib/shared/fx/errors";
import type { FxRateBatch, FxRateProvider, FxRateQuery } from "@/lib/shared/fx/types";

export const FAKE_FX_SOURCE_CODE = "fake";
export const FAKE_FX_AS_OF = "2026-12-01T00:00:00.000Z";
export const FAKE_FX_BASE = "EUR";

export type FakeFxOptions = {
  rates: Readonly<Record<string, number>>;
  asOf?: string;
  failure?: FxErrorCode;
};

export type FakeFxProvider = FxRateProvider & { readonly calls: FxRateQuery[] };

export function createFakeFxProvider(options: FakeFxOptions): FakeFxProvider {
  const calls: FxRateQuery[] = [];
  return {
    code: FAKE_FX_SOURCE_CODE,
    calls,
    async fetchRates(query): Promise<FxRateBatch> {
      calls.push(query);
      if (options.failure) throw new FxError(options.failure);
      if (query.base !== FAKE_FX_BASE) throw new FxError(FxErrorCode.UnsupportedBase);
      const rates: FxRateBatch["rates"] = [];
      const missing: string[] = [];
      for (const quote of new Set(query.quotes)) {
        const rateMicro = options.rates[quote];
        if (rateMicro === undefined) missing.push(quote);
        else rates.push({ base: FAKE_FX_BASE, quote, rateMicro });
      }
      return {
        source: FAKE_FX_SOURCE_CODE,
        asOf: options.asOf ?? FAKE_FX_AS_OF,
        rates,
        missing,
      };
    },
  };
}
