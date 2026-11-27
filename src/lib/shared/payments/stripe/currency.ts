import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import type { CurrencyCode } from "@/lib/shared/payments/types";

export const STRIPE_SUPPORTED_CURRENCIES: ReadonlySet<CurrencyCode> = new Set([
  "EUR",
  "USD",
  "GBP",
  "BRL",
]);

export function toStripeCurrency(currency: CurrencyCode): string {
  if (!STRIPE_SUPPORTED_CURRENCIES.has(currency)) {
    throw new PaymentError(PaymentErrorCode.UnsupportedCurrency);
  }
  return currency.toLowerCase();
}

export function fromStripeCurrency(currency: string): CurrencyCode | null {
  const iso = currency.toUpperCase();
  return STRIPE_SUPPORTED_CURRENCIES.has(iso) ? iso : null;
}
