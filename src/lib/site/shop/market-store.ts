import { StoredKey } from "@/lib/shared/stored-keys";
import { readStoredText, writeStoredText } from "@/lib/shared/stored";

export const MARKET_COOKIE = StoredKey.Market;

const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const COOKIE_MAX_AGE_SECONDS = 31_536_000;
const COOKIE_SEPARATOR = ";";

const listeners = new Set<() => void>();
let memoryCountry: string | null = null;

export const isCountryCode = (value: string | null | undefined): value is string =>
  typeof value === "string" && COUNTRY_PATTERN.test(value);

export const countryFromCookie = (cookie: string | null | undefined): string | null => {
  for (const part of (cookie ?? "").split(COOKIE_SEPARATOR)) {
    const [name, value] = part.trim().split("=");
    if (name === MARKET_COOKIE && isCountryCode(value)) return value;
  }
  return null;
};

export const readCountry = (): string | null => {
  const stored = readStoredText(StoredKey.Market);
  if (isCountryCode(stored)) return stored;
  const cookie = typeof document === "undefined" ? null : countryFromCookie(document.cookie);
  return cookie ?? memoryCountry;
};

export const readServerCountry = (): string | null => null;

export const rememberCountry = (country: string) => {
  if (!isCountryCode(country)) return;
  memoryCountry = country;
  writeStoredText(StoredKey.Market, country);
  document.cookie = `${MARKET_COOKIE}=${country}; path=/; max-age=${COOKIE_MAX_AGE_SECONDS}; samesite=lax`;
  listeners.forEach((listener) => listener());
};

export const subscribeCountry = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};
