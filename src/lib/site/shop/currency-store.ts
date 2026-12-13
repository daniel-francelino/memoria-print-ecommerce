import { StoredKey } from "@/lib/shared/stored-keys";
import { readStoredText, writeStoredText } from "@/lib/shared/stored";
import type { PublicCurrency } from "@/lib/site/shop/catalog-types";

export const CURRENCY_COOKIE = StoredKey.Currency;

const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const COOKIE_MAX_AGE_SECONDS = 31_536_000;
const COOKIE_SEPARATOR = ";";

const listeners = new Set<() => void>();
let memoryCurrency: string | null = null;

export const isCurrencyCode = (value: string | null | undefined): value is string =>
  typeof value === "string" && CURRENCY_PATTERN.test(value);

export const currencyFromCookie = (cookie: string | null | undefined): string | null => {
  for (const part of (cookie ?? "").split(COOKIE_SEPARATOR)) {
    const [name, value] = part.trim().split("=");
    if (name === CURRENCY_COOKIE && isCurrencyCode(value)) return value;
  }
  return null;
};

export const readCurrency = (): string | null => {
  const stored = readStoredText(StoredKey.Currency);
  if (isCurrencyCode(stored)) return stored;
  const cookie = typeof document === "undefined" ? null : currencyFromCookie(document.cookie);
  return cookie ?? memoryCurrency;
};

export const readServerCurrency = (): string | null => null;

export const rememberCurrency = (currency: string) => {
  if (!isCurrencyCode(currency)) return;
  memoryCurrency = currency;
  writeStoredText(StoredKey.Currency, currency);
  document.cookie = `${CURRENCY_COOKIE}=${currency}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; samesite=lax`;
  listeners.forEach((listener) => listener());
};

export const subscribeCurrency = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

export const currencyOverride = (
  selected: string | null | undefined,
  marketCurrency: string | null | undefined,
): string | null => (selected && selected !== marketCurrency ? selected : null);

export const selectCurrency = (
  released: PublicCurrency[],
  chosen: string | null | undefined,
  marketCurrency: string | null | undefined,
): PublicCurrency | null =>
  released.find((item) => item.code === chosen) ??
  released.find((item) => item.code === marketCurrency) ??
  released[0] ??
  null;
