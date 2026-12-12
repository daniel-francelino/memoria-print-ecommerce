import { errorLabel, logError } from "@/lib/shared/logger";
import { isPodError } from "@/lib/shared/pod/errors";
import { quoteItemReference } from "@/lib/shared/pod/gelato/mapping";
import { GELATO_QUOTE_CONTRACT_REASON } from "@/lib/shared/pod/gelato/unconfirmed";
import { PodQuoteConfidence, type PodQuote, type PodQuoteInput } from "@/lib/shared/pod/types";
import { fail, parseOutput, type Result } from "@/lib/shared/server-utils";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import type { ShippingQuoteCache } from "@/lib/site/shop/shipping-quote-cache";
import { hasControlCharacters } from "@/lib/site/shop/shipping-quote-text";
import {
  liveContextSchema,
  liveRecordSchema,
  SHIPPING_NAME_MAX,
  SHIPPING_OPTIONS_MAX,
  ShippingQuoteStatus,
  ShippingUnavailableReason,
  type ShippingQuoteInput,
  type ShippingQuoteView,
} from "@/lib/site/shop/shipping-quote-types";

export const SHIPPING_QUOTE_UNAVAILABLE_MESSAGE =
  "Indisponível no momento. Tente novamente mais tarde.";

const LOG_TAG = "shop_shipping_quote";
const LOG_PROVIDER_FAILED = "provider_failed";
const LOG_PROVIDER_TIMEOUT = "provider_timeout";
const LOG_CONTEXT_FAILED = "context_failed";
const LOG_RECORD_FAILED = "record_failed";
const LOG_NO_STATUS = "-";

const providerFailureLabel = (error: unknown) =>
  isPodError(error) ? `${error.code}:${error.status ?? LOG_NO_STATUS}` : errorLabel(error);

export type LiveShippingOption = {
  method: string;
  name: string | null;
  shippingCents: number;
  itemsCents: number;
  etaMin: number | null;
  etaMax: number | null;
  quoteRef: string | null;
  lineItems: { variantId: string; itemsCents: number }[];
};

export type ShippingQuoteDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  quote: (provider: string, input: PodQuoteInput) => Promise<PodQuote[]>;
  timeoutMs: number;
  cache?: ShippingQuoteCache;
  allowUnconfirmed?: boolean;
};

export type ShippingQuoteRequest = {
  tokenHash: string;
  input: ShippingQuoteInput;
  email?: string | undefined;
};

export type ShippingQuoteOutcome = Result<{ quote: ShippingQuoteView }>;

const unavailable = (reason: ShippingUnavailableReason): ShippingQuoteOutcome => ({
  ok: true,
  quote: { status: ShippingQuoteStatus.Unavailable, reason },
});

const etaOrLast = (value: number | null) => value ?? Number.POSITIVE_INFINITY;

export const compareShippingOptions = (
  a: Pick<LiveShippingOption, "shippingCents" | "etaMax" | "method">,
  b: Pick<LiveShippingOption, "shippingCents" | "etaMax" | "method">,
) => {
  if (a.shippingCents !== b.shippingCents) return a.shippingCents - b.shippingCents;
  const etaA = etaOrLast(a.etaMax);
  const etaB = etaOrLast(b.etaMax);
  if (etaA !== etaB) return etaA < etaB ? -1 : 1;
  if (a.method === b.method) return 0;
  return a.method < b.method ? -1 : 1;
};

const nameOf = (details: unknown): string | null => {
  const method = (details as { method?: { name?: unknown } } | null)?.method;
  const name = typeof method?.name === "string" ? method.name.trim() : "";
  return name.length > 0 && name.length <= SHIPPING_NAME_MAX && !hasControlCharacters(name)
    ? name
    : null;
};

const isCents = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= 0;

const coversCart = (quote: PodQuote, itemCount: number) => {
  if (!quote.itemReferenceIds) return false;
  const covered = new Set(quote.itemReferenceIds);
  return Array.from({ length: itemCount }, (_, index) => quoteItemReference(index)).every(
    (reference) => covered.has(reference),
  );
};

const hasUnconfirmedContract = (quote: PodQuote) =>
  quote.confidence === PodQuoteConfidence.Unconfirmed &&
  quote.unconfirmedReasons.includes(GELATO_QUOTE_CONTRACT_REASON);

const lineItemsOf = (quote: PodQuote, variantIds: readonly string[]) => {
  const costs = quote.itemCostsCents;
  if (!costs) return null;
  const items: { variantId: string; itemsCents: number }[] = [];
  for (const [index, variantId] of variantIds.entries()) {
    const cents = costs[quoteItemReference(index)];
    if (cents === undefined || !isCents(cents)) return null;
    items.push({ variantId, itemsCents: cents });
  }
  const total = items.reduce((sum, item) => sum + item.itemsCents, 0);
  return total === quote.itemsCents ? items : null;
};

const RECORD_OPTIONS_MAX = 20;

export type LiveSelection =
  { ok: true; options: LiveShippingOption[] } | { ok: false; reason: ShippingUnavailableReason };

export const selectLiveOptions = (
  quotes: readonly PodQuote[],
  itemCount: number,
  currency: string,
  allowUnconfirmed = false,
  variantIds: readonly string[] | null = null,
): LiveSelection => {
  const priced = quotes.filter(
    (quote) =>
      quote.currency === currency &&
      quote.shipmentMethodUid.length > 0 &&
      isCents(quote.shippingCents) &&
      isCents(quote.itemsCents) &&
      (allowUnconfirmed || !hasUnconfirmedContract(quote)),
  );
  const covering = priced.filter(
    (quote) =>
      coversCart(quote, itemCount) && (variantIds === null || lineItemsOf(quote, variantIds)),
  );
  if (covering.length === 0) {
    const reason =
      priced.length > 0
        ? ShippingUnavailableReason.NoSingleQuote
        : ShippingUnavailableReason.NoOptions;
    return { ok: false, reason };
  }
  const best = new Map<string, LiveShippingOption>();
  for (const quote of covering) {
    const option: LiveShippingOption = {
      method: quote.shipmentMethodUid,
      name: nameOf(quote.details),
      shippingCents: quote.shippingCents ?? 0,
      itemsCents: quote.itemsCents ?? 0,
      etaMin: quote.minDeliveryDays,
      etaMax: quote.maxDeliveryDays,
      quoteRef: quote.quoteRef,
      lineItems: variantIds === null ? [] : (lineItemsOf(quote, variantIds) ?? []),
    };
    const current = best.get(option.method);
    if (!current || compareShippingOptions(option, current) < 0) best.set(option.method, option);
  }
  return {
    ok: true,
    options: [...best.values()].sort(compareShippingOptions).slice(0, RECORD_OPTIONS_MAX),
  };
};

class QuoteTimeout extends Error {}

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new QuoteTimeout()), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : SHIPPING_QUOTE_UNAVAILABLE_MESSAGE;

export const runShippingQuote = async (
  deps: ShippingQuoteDeps,
  request: ShippingQuoteRequest,
): Promise<ShippingQuoteOutcome> => {
  const { input } = request;
  let raw: unknown;
  try {
    raw = await deps.rpc(ServiceRpc.ShopLiveQuoteContext, {
      p_token_hash: request.tokenHash,
      p_country: input.country,
    });
  } catch (error) {
    logError(LOG_TAG, LOG_CONTEXT_FAILED, errorLabel(error));
    return fail({ message: errorMessage(error) }, SHIPPING_QUOTE_UNAVAILABLE_MESSAGE);
  }
  const parsed = parseOutput(liveContextSchema, raw, SHIPPING_QUOTE_UNAVAILABLE_MESSAGE);
  if (!parsed.ok) return parsed;
  const context = parsed.value;
  if (context.status === "disabled") {
    return { ok: true, quote: { status: ShippingQuoteStatus.Disabled } };
  }
  if (context.status === "blocked") return unavailable(ShippingUnavailableReason.CartBlocked);

  const podInput: PodQuoteInput = {
    items: context.lines.map((line) => ({
      productUid: line.productUid,
      quantity: line.quantity,
    })),
    shipTo: {
      country: context.country,
      firstName: input.firstName,
      lastName: input.lastName,
      ...(request.email ? { email: request.email } : {}),
      postalCode: input.postalCode,
      city: input.city,
      addressLine1: input.line1,
      ...(input.region ? { region: input.region } : {}),
    },
    currency: context.currency,
  };

  const fetchQuotes = () => deps.quote(context.provider, podInput);
  const cacheKey = JSON.stringify([
    context.provider,
    context.cartHash,
    context.currency,
    [
      podInput.shipTo.country,
      podInput.shipTo.postalCode,
      podInput.shipTo.city,
      podInput.shipTo.addressLine1,
      podInput.shipTo.region,
    ],
    podInput.items,
  ]);
  let quotes: PodQuote[];
  try {
    quotes = await withTimeout(
      deps.cache ? deps.cache.load(cacheKey, fetchQuotes) : fetchQuotes(),
      deps.timeoutMs,
    );
  } catch (error) {
    if (error instanceof QuoteTimeout) logError(LOG_TAG, LOG_PROVIDER_TIMEOUT);
    else logError(LOG_TAG, LOG_PROVIDER_FAILED, providerFailureLabel(error));
    return unavailable(ShippingUnavailableReason.Provider);
  }

  const selection = selectLiveOptions(
    quotes,
    context.lines.length,
    context.currency,
    deps.allowUnconfirmed,
    context.lines.map((line) => line.variantId),
  );
  if (!selection.ok) return unavailable(selection.reason);

  let recorded: unknown;
  try {
    recorded = await deps.rpc(ServiceRpc.ShopLiveQuoteRecord, {
      p_token_hash: request.tokenHash,
      p_cart_hash: context.cartHash,
      p_country: context.country,
      p_postal: input.postalCode ?? null,
      p_provider: context.provider,
      p_currency: context.currency,
      p_options: selection.options.map((option) => ({
        method: option.method,
        name: option.name,
        quoteRef: option.quoteRef,
        shippingCents: option.shippingCents,
        itemsCents: option.itemsCents,
        etaMin: option.etaMin,
        etaMax: option.etaMax,
        lineItems: option.lineItems,
      })),
    });
  } catch (error) {
    logError(LOG_TAG, LOG_RECORD_FAILED, errorLabel(error));
    return fail({ message: errorMessage(error) }, SHIPPING_QUOTE_UNAVAILABLE_MESSAGE);
  }
  const stored = parseOutput(liveRecordSchema, recorded, SHIPPING_QUOTE_UNAVAILABLE_MESSAGE);
  if (!stored.ok) return stored;
  if (stored.value.status === "unavailable")
    return unavailable(ShippingUnavailableReason.NoOptions);
  return {
    ok: true,
    quote: {
      status: ShippingQuoteStatus.Ok,
      currency: stored.value.currency,
      subtotalCents: stored.value.subtotalCents,
      options: [...stored.value.options]
        .sort(compareShippingOptions)
        .slice(0, SHIPPING_OPTIONS_MAX),
      expiresAt: stored.value.expiresAt,
    },
  };
};
