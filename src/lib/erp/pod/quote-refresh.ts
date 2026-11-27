import type { ValueOf } from "@/lib/shared/enums";
import { PodErrorCode, isPodError } from "@/lib/shared/pod/errors";
import type { PodProvider } from "@/lib/shared/pod/provider";
import type { PodQuote } from "@/lib/shared/pod/types";

export const PodResolutionCode = {
  NotFound: "pod_provider_not_found",
  Inactive: "pod_provider_inactive",
  NotConfigured: "pod_provider_not_configured",
} as const;
export type PodResolutionCode = ValueOf<typeof PodResolutionCode>;

export class PodResolutionError extends Error {
  readonly code: PodResolutionCode;

  constructor(code: PodResolutionCode) {
    super(code);
    this.name = "PodResolutionError";
    this.code = code;
  }
}

export type PodProviderFactory = (apiKey: string) => PodProvider;

export function resolvePodProvider(input: {
  code: string;
  row: { active: boolean } | null;
  apiKey: string | undefined;
  factories: Readonly<Record<string, PodProviderFactory>>;
}): PodProvider {
  if (!input.row) throw new PodResolutionError(PodResolutionCode.NotFound);
  if (!input.row.active) throw new PodResolutionError(PodResolutionCode.Inactive);
  const factory = input.factories[input.code];
  const key = input.apiKey?.trim();
  if (!factory || !key) throw new PodResolutionError(PodResolutionCode.NotConfigured);
  return factory(key);
}

export const PodFailureKey = {
  Auth: "pod_provider_auth",
  Rejected: "pod_provider_rejected",
  Unavailable: "pod_provider_unavailable",
  RateLimited: "pod_provider_rate_limited",
} as const;
export type PodFailureKey = ValueOf<typeof PodFailureKey>;

export type PodFailure = { key: PodFailureKey; retryable: boolean; rateLimited: boolean };

export function classifyPodFailure(error: unknown): PodFailure {
  if (!isPodError(error)) {
    return { key: PodFailureKey.Unavailable, retryable: true, rateLimited: false };
  }
  if (error.code === PodErrorCode.Auth) {
    return { key: PodFailureKey.Auth, retryable: false, rateLimited: false };
  }
  if (error.code === PodErrorCode.RateLimited) {
    return { key: PodFailureKey.RateLimited, retryable: true, rateLimited: true };
  }
  if (error.retryable) {
    return { key: PodFailureKey.Unavailable, retryable: true, rateLimited: false };
  }
  return { key: PodFailureKey.Rejected, retryable: false, rateLimited: false };
}

const TRANSIENT_DB_PATTERN =
  /fetch failed|network|timeout|timed out|connection|econn|etimedout|enotfound/i;

export const isTransientDbError = (message: string) => TRANSIENT_DB_PATTERN.test(message);

export type QuoteRecord = {
  country: string;
  currency: string;
  productCents: number | null;
  shippingCents: number | null;
  shipmentMethod: string | null;
  etaMinDays: number | null;
  etaMaxDays: number | null;
  quoteRef: string | null;
  validUntil: string | null;
};

export function toQuoteRecord(country: string, quote: PodQuote): QuoteRecord {
  return {
    country,
    currency: quote.currency,
    productCents: quote.itemsCents,
    shippingCents: quote.shippingCents,
    shipmentMethod: quote.shipmentMethodUid,
    etaMinDays: quote.minDeliveryDays,
    etaMaxDays: quote.maxDeliveryDays,
    quoteRef: quote.quoteRef,
    validUntil: quote.validUntil,
  };
}

export type QuoteTarget = { country: string; currency: string };

export const POD_NOT_ATTEMPTED_KEY = "pod_quote_not_attempted";
export const POD_RECENT_KEY = "pod_quote_recent";

export type CountryRefreshOutcome =
  | { country: string; ok: true; recorded: number; pending: number }
  | {
      country: string;
      ok: false;
      recorded: number;
      failureKey: string;
      retryable: boolean;
      notAttempted: boolean;
    };

export type QuoteRecorder = (record: QuoteRecord) => Promise<string | null>;

export const skippedOutcome = (country: string, failureKey: string): CountryRefreshOutcome => ({
  country,
  ok: false,
  recorded: 0,
  failureKey,
  retryable: failureKey === POD_NOT_ATTEMPTED_KEY,
  notAttempted: true,
});

export type FreshnessQuote = { country: string; quotedAt: string; validUntil: string | null };

export function splitFreshTargets(
  targets: readonly QuoteTarget[],
  quotes: readonly FreshnessQuote[],
  now: Date,
  windowMinutes: number,
): { stale: QuoteTarget[]; fresh: QuoteTarget[] } {
  const nowMs = now.getTime();
  const windowMs = windowMinutes * 60_000;
  const isFresh = (country: string) =>
    quotes.some((quote) => {
      if (quote.country !== country) return false;
      const live = quote.validUntil === null || Date.parse(quote.validUntil) > nowMs;
      return live && nowMs - Date.parse(quote.quotedAt) < windowMs;
    });
  const stale: QuoteTarget[] = [];
  const fresh: QuoteTarget[] = [];
  for (const target of targets) (isFresh(target.country) ? fresh : stale).push(target);
  return { stale, fresh };
}

export async function refreshCountryQuotes(input: {
  provider: PodProvider;
  productUid: string;
  targets: readonly QuoteTarget[];
  record: QuoteRecorder;
}): Promise<CountryRefreshOutcome[]> {
  const outcomes: CountryRefreshOutcome[] = [];
  let halted = false;
  for (const target of input.targets) {
    if (halted) {
      outcomes.push(skippedOutcome(target.country, POD_NOT_ATTEMPTED_KEY));
      continue;
    }
    let quotes: PodQuote[];
    try {
      quotes = await input.provider.quote({
        items: [{ productUid: input.productUid, quantity: 1 }],
        shipTo: { country: target.country },
        currency: target.currency,
      });
    } catch (error) {
      const failure = classifyPodFailure(error);
      halted = failure.rateLimited;
      outcomes.push({
        country: target.country,
        ok: false,
        recorded: 0,
        failureKey: failure.key,
        retryable: failure.retryable,
        notAttempted: false,
      });
      continue;
    }

    let recorded = 0;
    let pending = 0;
    let failedWith: string | null = null;
    for (const quote of quotes) {
      const record = toQuoteRecord(target.country, quote);
      const error = await input.record(record);
      if (error) {
        failedWith = error;
        break;
      }
      recorded += 1;
      if (record.productCents === null || record.shippingCents === null) pending += 1;
    }
    outcomes.push(
      failedWith === null
        ? { country: target.country, ok: true, recorded, pending }
        : {
            country: target.country,
            ok: false,
            recorded,
            failureKey: failedWith,
            retryable: isTransientDbError(failedWith),
            notAttempted: false,
          },
    );
  }
  return outcomes;
}
