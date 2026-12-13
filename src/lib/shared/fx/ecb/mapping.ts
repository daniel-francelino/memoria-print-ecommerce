import { FxError, FxErrorCode } from "@/lib/shared/fx/errors";
import {
  ECB_AS_OF_SUFFIX,
  ECB_BASE_CURRENCY,
  ECB_DECIMAL_PATTERN,
  ECB_RATE_PATTERN,
  ECB_SOURCE_CODE,
  ECB_TIME_PATTERN,
} from "@/lib/shared/fx/ecb/endpoints";
import { ecbDailySchema } from "@/lib/shared/fx/ecb/schemas";
import { FX_MICRO_DIGITS, type FxRateBatch, type FxRateQuery } from "@/lib/shared/fx/types";

const ROUND_UP_DIGIT = 5;
const MICRO_SCALE_BIG = 10n ** BigInt(FX_MICRO_DIGITS);

export function decimalToMicro(value: string): number {
  const match = ECB_DECIMAL_PATTERN.exec(value);
  if (!match) throw new FxError(FxErrorCode.UnexpectedResponse);
  const whole = match[1] ?? "";
  const fraction = match[2] ?? "";
  const kept = fraction.slice(0, FX_MICRO_DIGITS).padEnd(FX_MICRO_DIGITS, "0");
  const next = Number(fraction.charAt(FX_MICRO_DIGITS) || "0");
  let micro = BigInt(whole) * MICRO_SCALE_BIG + BigInt(kept);
  if (next >= ROUND_UP_DIGIT) micro += 1n;
  if (micro <= 0n || micro > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new FxError(FxErrorCode.UnexpectedResponse);
  }
  return Number(micro);
}

export function parseEcbDaily(body: string) {
  const times = [...body.matchAll(ECB_TIME_PATTERN)].map((item) => item[1] ?? "");
  const rates = [...body.matchAll(ECB_RATE_PATTERN)].map((item) => ({
    currency: item[1] ?? "",
    rate: item[2] ?? "",
  }));
  if (times.length !== 1) throw new FxError(FxErrorCode.UnexpectedResponse);
  const parsed = ecbDailySchema.safeParse({ date: times[0], rates });
  if (!parsed.success) throw new FxError(FxErrorCode.UnexpectedResponse);
  const codes = new Set(parsed.data.rates.map((item) => item.currency));
  if (codes.size !== parsed.data.rates.length || codes.has(ECB_BASE_CURRENCY)) {
    throw new FxError(FxErrorCode.UnexpectedResponse);
  }
  return parsed.data;
}

export function mapEcbDaily(body: string, query: FxRateQuery): FxRateBatch {
  if (query.base !== ECB_BASE_CURRENCY) throw new FxError(FxErrorCode.UnsupportedBase);
  const daily = parseEcbDaily(body);
  const byCurrency = new Map(daily.rates.map((item) => [item.currency, item.rate]));
  const wanted = [...new Set(query.quotes)].filter((code) => code !== ECB_BASE_CURRENCY);
  const rates: FxRateBatch["rates"] = [];
  const missing: string[] = [];
  for (const quote of wanted) {
    const raw = byCurrency.get(quote);
    if (raw === undefined) {
      missing.push(quote);
      continue;
    }
    rates.push({ base: ECB_BASE_CURRENCY, quote, rateMicro: decimalToMicro(raw) });
  }
  return {
    source: ECB_SOURCE_CODE,
    asOf: `${daily.date}${ECB_AS_OF_SUFFIX}`,
    rates,
    missing,
  };
}
