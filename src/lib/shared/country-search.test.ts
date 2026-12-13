import { describe, expect, it } from "vitest";
import { countryListFor } from "@/lib/shared/countries";
import { rankCountries, rankDialCountries } from "@/lib/shared/country-search";
import { phoneCountries } from "@/lib/shared/phone";

const pt = countryListFor("pt");
const names = (query: string, market?: string) =>
  rankCountries(pt, query, market).map((item) => item.name);
const codes = (query: string, market?: string) =>
  rankCountries(pt, query, market).map((item) => item.code);

describe("rankCountries", () => {
  it("puts an exact code first", () => {
    expect(codes("br")[0]).toBe("BR");
  });

  it("puts names starting with the query first", () => {
    const first = rankCountries(pt, "p")[0];
    expect(first?.name.toLowerCase().startsWith("p")).toBe(true);
  });

  it("finds Portugal for port", () => {
    expect(codes("port", "PT")[0]).toBe("PT");
    expect(codes("port")).toContain("PT");
  });

  it("matches words inside names", () => {
    expect(codes("unidos")).toContain("US");
    const uni = codes("uni");
    expect(uni).toContain("US");
    expect(uni).toContain("GB");
  });

  it("ignores diacritics", () => {
    expect(names("sao").some((name) => name.startsWith("São Tomé"))).toBe(true);
  });

  it("returns nothing without matches", () => {
    expect(rankCountries(pt, "zzzzqq")).toEqual([]);
  });

  it("prefers the current market on ties", () => {
    expect(codes("uni")[0]).not.toBe("GB");
    expect(codes("uni", "GB")[0]).toBe("GB");
  });

  it("pins the market and keeps alphabetical order for an empty query", () => {
    const ranked = rankCountries(pt, "  ", "BR");
    expect(ranked[0]?.code).toBe("BR");
    expect(ranked.slice(1).map((item) => item.code)).toEqual(
      pt.filter((item) => item.code !== "BR").map((item) => item.code),
    );
  });
});

describe("countryListFor", () => {
  it("localizes names per language", () => {
    const name = (language: "pt" | "en" | "es") =>
      countryListFor(language).find((item) => item.code === "DE")?.name;
    expect(name("pt")).toBe("Alemanha");
    expect(name("en")).toBe("Germany");
    expect(name("es")).toBe("Alemania");
  });

  it("caches per language", () => {
    expect(countryListFor("en")).toBe(countryListFor("en"));
    expect(countryListFor("en")).not.toBe(countryListFor("es"));
  });

  it("sorts by the language collation", () => {
    const list = countryListFor("pt").map((item) => item.name);
    const sorted = [...list].sort((a, b) => a.localeCompare(b, "pt-PT"));
    expect(list).toEqual(sorted);
  });

  it("only contains resolvable countries", () => {
    for (const item of countryListFor("en")) {
      expect(item.name).not.toBe(item.code);
      expect(item.code).toMatch(/^[A-Z]{2}$/);
    }
    expect(countryListFor("en").length).toBeGreaterThan(200);
  });
});

describe("rankDialCountries", () => {
  const list = phoneCountries();
  const dialCodes = (query: string, market?: string) =>
    rankDialCountries(list, query, market).map((item) => item.code);

  it("matches calling codes with or without plus", () => {
    expect(dialCodes("+351")).toEqual(["PT"]);
    expect(dialCodes("351")).toEqual(["PT"]);
    expect(dialCodes("+ 351")).toEqual(["PT"]);
  });

  it("matches calling code prefixes and puts the exact code first", () => {
    const result = dialCodes("+3");
    expect(result).toContain("PT");
    expect(result).toContain("ES");
    expect(dialCodes("+1", "CA")[0]).toBe("CA");
  });

  it("falls back to name ranking for text", () => {
    expect(dialCodes("port")[0]).toBe("PT");
    expect(dialCodes("")).toHaveLength(list.length);
  });
});
