import { afterEach, describe, expect, it, vi } from "vitest";
import { StoredKey } from "@/lib/shared/stored-keys";
import {
  MARKET_COOKIE,
  countryFromCookie,
  readCountry,
  rememberCountry,
} from "@/lib/site/shop/market-store";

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

describe("market cookie", () => {
  it("shares the stored key", () => {
    expect(MARKET_COOKIE).toBe(StoredKey.Market);
  });

  it("reads a valid country and ignores tampered values", () => {
    expect(countryFromCookie(`a=1; ${MARKET_COOKIE}=ES; b=2`)).toBe("ES");
    expect(countryFromCookie(`${MARKET_COOKIE}=<script>`)).toBeNull();
    expect(countryFromCookie(`${MARKET_COOKIE}=es`)).toBeNull();
    expect(countryFromCookie(null)).toBeNull();
  });
});

describe("country selection with blocked storage", () => {
  it("keeps the choice through the cookie", () => {
    const jar = stubBrowser("");
    rememberCountry("ES");
    expect(jar.cookie).toBe(`${MARKET_COOKIE}=ES`);
    expect(readCountry()).toBe("ES");
  });

  it("keeps the choice in memory when cookies are blocked too", () => {
    stubBrowser("");
    vi.stubGlobal("document", { cookie: "" });
    rememberCountry("FR");
    expect(readCountry()).toBe("FR");
  });
});
