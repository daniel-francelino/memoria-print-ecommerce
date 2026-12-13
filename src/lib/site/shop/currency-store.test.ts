import { afterEach, describe, expect, it, vi } from "vitest";
import { StoredKey } from "@/lib/shared/stored-keys";
import {
  CURRENCY_COOKIE,
  currencyFromCookie,
  readCurrency,
  rememberCurrency,
  selectCurrency,
} from "@/lib/site/shop/currency-store";

const EUR = { code: "EUR", name: "Euro", exponent: 2 };
const USD = { code: "USD", name: "US dollar", exponent: 2 };

const stubBrowser = (cookie: string) => {
  const jar = { cookie };
  vi.stubGlobal("document", {
    get cookie() {
      return jar.cookie;
    },
    set cookie(value: string) {
      jar.cookie = value.split(";")[0] ?? "";
    },
  });
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  });
  return jar;
};

afterEach(() => vi.unstubAllGlobals());

describe("currency cookie", () => {
  it("shares the stored key", () => {
    expect(CURRENCY_COOKIE).toBe(StoredKey.Currency);
  });

  it("reads a valid currency and ignores tampered values", () => {
    expect(currencyFromCookie(`a=1; ${CURRENCY_COOKIE}=EUR; b=2`)).toBe("EUR");
    expect(currencyFromCookie(`${CURRENCY_COOKIE}=eur`)).toBeNull();
    expect(currencyFromCookie(`${CURRENCY_COOKIE}=EURO`)).toBeNull();
    expect(currencyFromCookie(null)).toBeNull();
  });

  it("falls back to the cookie when storage is blocked", () => {
    stubBrowser(`${CURRENCY_COOKIE}=USD`);
    expect(readCurrency()).toBe("USD");
  });

  it("remembers the choice through the cookie when storage is blocked", () => {
    const jar = stubBrowser("");
    rememberCurrency("EUR");
    expect(jar.cookie).toBe(`${CURRENCY_COOKIE}=EUR`);
    expect(readCurrency()).toBe("EUR");
  });

  it("ignores an invalid currency on write", () => {
    const jar = stubBrowser("");
    rememberCurrency("euro");
    expect(jar.cookie).toBe("");
  });
});

describe("selectCurrency", () => {
  it("accepts a chosen currency only when it is released", () => {
    expect(selectCurrency([EUR, USD], "USD", "EUR")).toEqual(USD);
    expect(selectCurrency([EUR], "USD", "EUR")).toEqual(EUR);
  });

  it("defaults to the market currency, then the first released one", () => {
    expect(selectCurrency([USD, EUR], null, "EUR")).toEqual(EUR);
    expect(selectCurrency([USD], null, "EUR")).toEqual(USD);
  });

  it("returns null when nothing is released", () => {
    expect(selectCurrency([], "EUR", "EUR")).toBeNull();
  });
});
