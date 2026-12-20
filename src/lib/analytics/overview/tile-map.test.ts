import { describe, expect, it } from "vitest";
import { CountryBucket } from "@/lib/analytics/overview/country-constants";
import { centroidOf } from "@/lib/analytics/overview/country-centroids";
import { GlobeMetric } from "@/lib/analytics/overview/globe-markers";
import { TILE_LEVELS, tileLevelOf, tileMapOf } from "@/lib/analytics/overview/tile-map";
import { TILE_COLUMNS, TILE_LAYOUT, TILE_ROWS } from "@/lib/analytics/overview/tile-map-layout";

const visit = (code: string, person: number) => ({ code, person });
const paid = (countryCode: string, total: number) => ({ countryCode, paid: total });

describe("tile layout", () => {
  it("keeps every cell inside the grid and unique", () => {
    const seen = new Set<string>();
    for (const [column, row] of Object.values(TILE_LAYOUT)) {
      expect(column).toBeGreaterThanOrEqual(0);
      expect(column).toBeLessThan(TILE_COLUMNS);
      expect(row).toBeGreaterThanOrEqual(0);
      expect(row).toBeLessThan(TILE_ROWS);
      const key = `${column}:${row}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
  });

  it("only uses known country codes", () => {
    for (const code of Object.keys(TILE_LAYOUT)) {
      expect(code).toMatch(/^[A-Z]{2}$/);
      expect(centroidOf(code)).toBeDefined();
    }
  });
});

describe("tileLevelOf", () => {
  it("scales from 1 to the top level", () => {
    expect(tileLevelOf(1, 100)).toBe(1);
    expect(tileLevelOf(26, 100)).toBe(2);
    expect(tileLevelOf(51, 100)).toBe(3);
    expect(tileLevelOf(100, 100)).toBe(TILE_LEVELS);
  });

  it("falls back to level 1 without a scale", () => {
    expect(tileLevelOf(5, 0)).toBe(1);
    expect(tileLevelOf(0, 10)).toBe(1);
  });
});

describe("tileMapOf", () => {
  it("is empty without data", () => {
    const map = tileMapOf([], [], GlobeMetric.Visits);
    expect(map.tiles).toEqual([]);
    expect(map.unplaced).toEqual([]);
  });

  it("shows a country with a single visit with its real count", () => {
    const map = tileMapOf([visit("PT", 1)], [], GlobeMetric.Visits);
    expect(map.tiles).toHaveLength(1);
    expect(map.tiles[0]?.value).toBe(1);
  });

  it("drops buckets and zero values and sorts by value", () => {
    const map = tileMapOf(
      [visit("ES", 3), visit("PT", 9), visit(CountryBucket.Unknown, 50), visit("FR", 0)],
      [],
      GlobeMetric.Visits,
    );
    expect(map.tiles.map((tile) => tile.code)).toEqual(["PT", "ES"]);
    expect(map.max).toBe(9);
  });

  it("lists countries without a tile separately", () => {
    const map = tileMapOf([visit("PT", 4), visit("TV", 2)], [], GlobeMetric.Visits);
    expect(map.tiles.map((tile) => tile.code)).toEqual(["PT"]);
    expect(map.unplaced).toEqual([{ code: "TV", value: 2 }]);
  });

  it("reads only the selected metric", () => {
    const visits = [visit("PT", 40)];
    const sales = [paid("BR", 2)];
    expect(tileMapOf(visits, sales, GlobeMetric.Paid).tiles.map((tile) => tile.code)).toEqual([
      "BR",
    ]);
    expect(tileMapOf(visits, sales, GlobeMetric.Visits).tiles.map((tile) => tile.code)).toEqual([
      "PT",
    ]);
  });
});
