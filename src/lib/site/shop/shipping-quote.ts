import { logError } from "@/lib/shared/logger";
import { quoteItemReference } from "@/lib/shared/pod/gelato/mapping";
import type { PodQuote, PodQuoteInput } from "@/lib/shared/pod/types";
import { fail, parseOutput, type Result } from "@/lib/shared/server-utils";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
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

export type LiveShippingOption = {
  method: string;
  name: string | null;
  shippingCents: number;
  itemsCents: number;
  etaMin: number | null;
  etaMax: number | null;
  quoteRef: string | null;
};

export type ShippingQuoteDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  quote: (provider: string, input: PodQuoteInput) => Promise<PodQuote[]>;
  timeoutMs: number;
};

export type ShippingQuoteRequest = { tokenHash: string; input: ShippingQuoteInput };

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

const hasControl = (value: string) =>
  [...value].some((char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127;
  });

const nameOf = (details: unknown): string | null => {
  const method = (details as { method?: { name?: unknown } } | null)?.method;
  const name = typeof method?.name === "string" ? method.name.trim() : "";
  return name.length > 0 && name.length <= SHIPPING_NAME_MAX && !hasControl(name) ? name : null;
};

const isCents = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= 0;

const coversCart = (quote: PodQuote, itemCount: number, groupCount: number) => {
  if (!quote.itemReferenceIds) return groupCount === 1;
  const covered = new Set(quote.itemReferenceIds);
  return Array.from({ length: itemCount }, (_, index) => quoteItemReference(index)).every(
    (reference) => covered.has(reference),
  );
};

export type LiveSelection =
  { ok: true; options: LiveShippingOption[] } | { ok: false; reason: ShippingUnavailableReason };

export const selectLiveOptions = (
  quotes: readonly PodQuote[],
  itemCount: number,
  currency: string,
): LiveSelection => {
  const groups = new Set(quotes.map((quote) => quote.groupIndex)).size;
  const priced = quotes.filter(
    (quote) =>
      quote.currency === currency &&
      quote.shipmentMethodUid.length > 0 &&
      isCents(quote.shippingCents) &&
      isCents(quote.itemsCents),
  );
  const covering = priced.filter((quote) => coversCart(quote, itemCount, groups));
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
    };
    const current = best.get(option.method);
    if (!current || compareShippingOptions(option, current) < 0) best.set(option.method, option);
  }
  const options = [...best.values()].sort(compareShippingOptions).slice(0, SHIPPING_OPTIONS_MAX);
  return { ok: true, options };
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
      ...(input.postalCode ? { postalCode: input.postalCode } : {}),
      ...(input.city ? { city: input.city } : {}),
      ...(input.line1 ? { addressLine1: input.line1 } : {}),
      ...(input.region ? { region: input.region } : {}),
    },
    currency: context.currency,
  };

  let quotes: PodQuote[];
  try {
    quotes = await withTimeout(deps.quote(context.provider, podInput), deps.timeoutMs);
  } catch (error) {
    logError(LOG_TAG, error instanceof QuoteTimeout ? LOG_PROVIDER_TIMEOUT : LOG_PROVIDER_FAILED);
    return unavailable(ShippingUnavailableReason.Provider);
  }

  const selection = selectLiveOptions(quotes, context.lines.length, context.currency);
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
      })),
    });
  } catch (error) {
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
