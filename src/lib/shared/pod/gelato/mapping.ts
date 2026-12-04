import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import {
  GELATO_ORDER_TYPE,
  GELATO_QUOTE_TTL_MS,
  GELATO_TWO_DECIMAL_CURRENCIES,
  MINOR_UNIT_EXPONENT,
} from "@/lib/shared/pod/gelato/endpoints";
import {
  GELATO_QUOTE_CONTRACT_REASON,
  GELATO_QUOTE_COUNTRY_LEVEL_REASON,
  GelatoUnconfirmed,
} from "@/lib/shared/pod/gelato/unconfirmed";
import type { GelatoOrder, GelatoQuoteResponse } from "@/lib/shared/pod/gelato/schemas";
import { PodOrderStatus, PodQuoteConfidence } from "@/lib/shared/pod/types";
import type { PodOrder, PodOrderInput, PodQuote, PodQuoteInput } from "@/lib/shared/pod/types";

export function toCents(amount: number): number {
  return Math.round(Number((amount * 10 ** MINOR_UNIT_EXPONENT).toFixed(6)));
}

export function assertSupportedCurrency(currency: string): string {
  const code = currency.toUpperCase();
  if (!GELATO_TWO_DECIMAL_CURRENCIES.includes(code)) {
    throw new PodError(PodErrorCode.InvalidRequest);
  }
  return code;
}

function isCompleteQuoteRecipient(shipTo: PodQuoteInput["shipTo"]): boolean {
  return Boolean(
    shipTo.name && shipTo.email && shipTo.postalCode && shipTo.city && shipTo.addressLine1,
  );
}

function buildQuoteRecipient(shipTo: PodQuoteInput["shipTo"]) {
  if (GelatoUnconfirmed.QuoteRequiresFullRecipient && !isCompleteQuoteRecipient(shipTo)) {
    throw new PodError(PodErrorCode.InvalidRequest);
  }
  const name = shipTo.name ? splitName(shipTo.name) : null;
  return {
    ...(name ?? {}),
    ...(shipTo.email ? { email: shipTo.email } : {}),
    country: shipTo.country,
    ...(shipTo.postalCode ? { postCode: shipTo.postalCode } : {}),
    ...(shipTo.region ? { state: shipTo.region } : {}),
    ...(shipTo.city ? { city: shipTo.city } : {}),
    ...(shipTo.addressLine1 ? { addressLine1: shipTo.addressLine1 } : {}),
  };
}

export function buildQuoteRequest(input: PodQuoteInput) {
  return {
    orderReferenceId: "quote",
    customerReferenceId: "quote",
    currency: input.currency,
    allowMultipleQuotes: true,
    recipient: buildQuoteRecipient(input.shipTo),
    products: input.items.map((item, index) => ({
      itemReferenceId: `item-${index + 1}`,
      productUid: item.productUid,
      quantity: item.quantity,
    })),
  };
}

export function quoteUnconfirmedReasons(shipTo: PodQuoteInput["shipTo"]): string[] {
  const reasons: string[] = [];
  if (!GelatoUnconfirmed.QuoteContract) reasons.push(GELATO_QUOTE_CONTRACT_REASON);
  if (!isCompleteQuoteRecipient(shipTo)) reasons.push(GELATO_QUOTE_COUNTRY_LEVEL_REASON);
  return reasons;
}

export function mapQuoteResponse(
  response: GelatoQuoteResponse,
  currency: string,
  startedAt: Date,
  shipTo: PodQuoteInput["shipTo"],
): PodQuote[] {
  const unconfirmedReasons = quoteUnconfirmedReasons(shipTo);
  const validUntil = new Date(startedAt.getTime() + GELATO_QUOTE_TTL_MS).toISOString();
  const quotes: PodQuote[] = [];
  response.quotes.forEach((group, groupIndex) => {
    const itemsCents = group.products
      ? group.products.reduce((sum, product) => sum + toCents(product.price), 0)
      : null;
    const discarded = group.shipmentMethods.filter((method) => !method.shipmentMethodUid).length;
    for (const method of group.shipmentMethods) {
      if (!method.shipmentMethodUid) continue;
      if (method.currency.toUpperCase() !== currency) {
        throw new PodError(PodErrorCode.UnexpectedResponse, 200);
      }
      const methodCents = toCents(method.price);
      quotes.push({
        quoteRef: group.id ?? null,
        groupIndex,
        shipmentMethodUid: method.shipmentMethodUid,
        itemsCents,
        shippingCents: itemsCents === null ? null : methodCents,
        priceCents: itemsCents === null ? methodCents : itemsCents + methodCents,
        currency,
        minDeliveryDays: method.minDeliveryDays ?? null,
        maxDeliveryDays: method.maxDeliveryDays ?? null,
        validUntil,
        confidence:
          unconfirmedReasons.length > 0
            ? PodQuoteConfidence.Unconfirmed
            : PodQuoteConfidence.Confirmed,
        unconfirmedReasons,
        details: { method, discardedWithoutUid: discarded },
      });
    }
  });
  return quotes;
}

export function splitName(name: string): { firstName: string; lastName: string } {
  const parts = name.trim().split(/\s+/);
  const lastName = parts.length > 1 ? (parts.pop() ?? "") : "";
  return { firstName: parts.join(" "), lastName };
}

export function buildOrderRequest(input: PodOrderInput) {
  return {
    orderType: GELATO_ORDER_TYPE,
    orderReferenceId: input.referenceId,
    customerReferenceId: input.customerReferenceId,
    currency: input.currency,
    shipmentMethodUid: input.shipmentMethodUid,
    shippingAddress: {
      ...splitName(input.recipient.name),
      email: input.recipient.email,
      phone: input.recipient.phone,
      country: input.recipient.country,
      postCode: input.recipient.postalCode,
      state: input.recipient.region,
      city: input.recipient.city,
      addressLine1: input.recipient.addressLine1,
      addressLine2: input.recipient.addressLine2,
    },
    items: input.items.map((item) => ({
      itemReferenceId: item.itemReferenceId,
      productUid: item.productUid,
      quantity: item.quantity,
      files: item.files.map((file) => ({ type: file.type, url: file.url })),
    })),
  };
}

const ORDER_STATUSES: ReadonlySet<string> = new Set(Object.values(PodOrderStatus));

export function mapOrderStatus(raw: string | undefined): PodOrderStatus {
  const value = raw?.toLowerCase();
  if (value && ORDER_STATUSES.has(value)) return value as PodOrderStatus;
  return PodOrderStatus.Unknown;
}

export function mapOrder(order: GelatoOrder): PodOrder {
  return {
    externalId: order.id,
    referenceId: order.orderReferenceId,
    status: mapOrderStatus(order.fulfillmentStatus ?? order.status),
    details: order,
  };
}

const REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function assertValidOrderInput(input: PodOrderInput): string {
  const currency = assertSupportedCurrency(input.currency);
  const valid =
    REFERENCE_PATTERN.test(input.referenceId) &&
    input.shipmentMethodUid.length > 0 &&
    input.items.length > 0 &&
    input.items.every(
      (item) =>
        REFERENCE_PATTERN.test(item.itemReferenceId) &&
        Number.isInteger(item.quantity) &&
        item.quantity >= 1 &&
        item.files.length > 0 &&
        item.files.every((file) => isHttpsUrl(file.url)),
    );
  if (!valid) throw new PodError(PodErrorCode.InvalidRequest);
  return currency;
}
