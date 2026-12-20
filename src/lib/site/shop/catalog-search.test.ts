import { describe, expect, it } from "vitest";
import {
  buildCatalogSearch,
  parseCatalogSearch,
  CatalogSort,
  refineEntries,
  sortEntries,
  type CatalogEntry,
} from "@/lib/site/shop/catalog-search";

const entry = (id: string, fromPriceCents: number | null): CatalogEntry => ({
  id,
  name: id,
  text: "",
  collectionId: null,
  image: null,
  buyable:
    fromPriceCents === null ? null : { fromPriceCents, previousPriceCents: null, variantCount: 1 },
});

const idsOf = (entries: CatalogEntry[]): string[] => entries.map((item) => item.id);

const mixed = [entry("u1", null), entry("b2", 900), entry("u2", null), entry("b1", 500)];

describe("sortEntries", () => {
  it("puts buyable first and keeps the original order in featured", () => {
    expect(idsOf(sortEntries(mixed, CatalogSort.Featured))).toEqual(["b2", "b1", "u1", "u2"]);
  });

  it("sorts buyable by price ascending and keeps unavailable last in original order", () => {
    expect(idsOf(sortEntries(mixed, CatalogSort.PriceAsc))).toEqual(["b1", "b2", "u1", "u2"]);
  });

  it("sorts buyable by price descending and keeps unavailable last in original order", () => {
    expect(idsOf(sortEntries(mixed, CatalogSort.PriceDesc))).toEqual(["b2", "b1", "u1", "u2"]);
  });

  it("does not mutate the input", () => {
    sortEntries(mixed, CatalogSort.PriceAsc);
    expect(idsOf(mixed)).toEqual(["u1", "b2", "u2", "b1"]);
  });
});

describe("refineEntries", () => {
  it("applies availability first after filtering", () => {
    expect(idsOf(refineEntries(mixed, { q: "u" }))).toEqual(["u1", "u2"]);
    expect(idsOf(refineEntries(mixed, { available: true }))).toEqual(["b2", "b1"]);
  });
});

describe("page in search", () => {
  it("keeps valid pages and marks bad ones invalid", () => {
    expect(parseCatalogSearch({ page: "2" }).page).toBe(2);
    expect(parseCatalogSearch({ page: 3 }).page).toBe(3);
    expect(parseCatalogSearch({}).page).toBeUndefined();
    expect(parseCatalogSearch({ page: "abc" }).page).toBe(0);
    expect(parseCatalogSearch({ page: -1 }).page).toBe(0);
  });

  it("accepts the old country param without keeping it", () => {
    expect(parseCatalogSearch({ country: "PT", page: 2 })).toEqual({ page: 2 });
  });

  it("drops page when filters change", () => {
    expect(buildCatalogSearch({ ...parseCatalogSearch({ page: 3 }), q: "mar" })).toEqual({
      q: "mar",
    });
  });
});
