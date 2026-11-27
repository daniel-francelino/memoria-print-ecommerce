import { PodError, PodErrorCode } from "@/lib/shared/pod/errors";
import {
  GELATO_QUOTE_TTL_MS,
  GELATO_TWO_DECIMAL_CURRENCIES,
  MINOR_UNIT_EXPONENT,
} from "@/lib/shared/pod/gelato/endpoints";
import type { GelatoQuoteResponse } from "@/lib/shared/pod/gelato/schemas";
import type { PodQuote, PodQuoteInput } from "@/lib/shared/pod/types";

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

export function buildQuoteRequest(input: PodQuoteInput) {
  return {
    orderReferenceId: "quote",
    customerReferenceId: "quote",
    currency: input.currency,
    allowMultipleQuotes: true,
    recipient: { country: input.shipTo.country, postCode: input.shipTo.postalCode },
    products: input.items.map((item, index) => ({
      itemReferenceId: `item-${index + 1}`,
      productUid: item.productUid,
      quantity: item.quantity,
    })),
  };
}

export function mapQuoteResponse(
  response: GelatoQuoteResponse,
  currency: string,
  startedAt: Date,
): PodQuote[] {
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
        details: { method, discardedWithoutUid: discarded },
      });
    }
  });
  return quotes;
}
