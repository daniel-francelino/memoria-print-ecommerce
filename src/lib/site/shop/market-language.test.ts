import { describe, expect, it } from "vitest";
import { languageFromLocale } from "@/lib/shared/language";
import { marketLanguage, termsLocalesFor } from "@/lib/site/shop/market-language";
import type { PublicMarket } from "@/lib/site/shop/catalog-types";
import { selectOpenMarket } from "@/lib/site/shop/open-market";

const market = (overrides: Partial<PublicMarket>): PublicMarket => ({
  id: "11111111-1111-4111-8111-111111111111",
  countryCode: "PT",
  name: "Portugal",
  currency: "EUR",
  defaultLocale: "pt-PT",
  locales: ["pt-PT"],
  urlPrefix: null,
  ...overrides,
});

describe("termsLocalesFor", () => {
  it("maps pt to pt-PT when the market has it", () => {
    expect(termsLocalesFor(market({}), "pt")).toEqual(["pt-PT"]);
  });

  it("falls back to the default locale when the shown language has no legal text", () => {
    expect(termsLocalesFor(market({}), "en")).toEqual(["pt-PT"]);
  });

  it("uses the shown language when the market lists it", () => {
    expect(termsLocalesFor(market({ locales: ["pt-PT", "en"] }), "en")).toEqual(["en"]);
  });

  it("uses the default locale when locales is empty", () => {
    expect(termsLocalesFor(market({ locales: [] }), "pt")).toEqual(["pt-PT"]);
  });

  it("returns nothing without a market or any locale", () => {
    expect(termsLocalesFor(null, "pt")).toEqual([]);
    expect(termsLocalesFor(market({ locales: [], defaultLocale: null }), "pt")).toEqual([]);
  });
});

describe("marketLanguage", () => {
  it("takes the primary subtag of the default locale", () => {
    expect(marketLanguage(market({}))).toBe("pt");
    expect(marketLanguage(market({ defaultLocale: "fr-FR" }))).toBeNull();
    expect(marketLanguage(null)).toBeNull();
    expect(languageFromLocale("es-ES")).toBe("es");
  });
});

describe("selectOpenMarket", () => {
  const other = market({ id: "22222222-2222-4222-8222-222222222222", countryCode: "ES" });
  it("picks the stored country, else the first market", () => {
    expect(selectOpenMarket([market({}), other], "ES")).toBe(other);
    expect(selectOpenMarket([market({}), other], "XX")?.countryCode).toBe("PT");
    expect(selectOpenMarket([], "PT")).toBeNull();
  });
});
