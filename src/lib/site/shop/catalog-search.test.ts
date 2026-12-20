import { describe, expect, it } from "vitest";
import {
  batchEntries,
  CATALOG_BATCH_SIZE,
  CatalogSort,
  hasMoreEntries,
  refineEntries,
  remainingEntries,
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

describe("batches", () => {
  const many = Array.from({ length: CATALOG_BATCH_SIZE * 2 + 1 }, (_, index) =>
    entry(`p${index}`, 100),
  );

  it("reveals one batch at a time", () => {
    expect(batchEntries(many, 1)).toHaveLength(CATALOG_BATCH_SIZE);
    expect(batchEntries(many, 2)).toHaveLength(CATALOG_BATCH_SIZE * 2);
    expect(batchEntries(many, 9)).toHaveLength(many.length);
  });

  it("returns the entries not yet revealed", () => {
    expect(remainingEntries(many, 1)).toEqual(many.slice(CATALOG_BATCH_SIZE));
    expect(remainingEntries(many, 9)).toEqual([]);
  });

  it("reports whether more remain", () => {
    expect(hasMoreEntries(many, 1)).toBe(true);
    expect(hasMoreEntries(many, 3)).toBe(false);
  });
});
