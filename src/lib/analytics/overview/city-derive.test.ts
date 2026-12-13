import { describe, expect, it } from "vitest";
import { CityColumn, RenderCityBucket } from "@/lib/shared/analytics/render-constants";
import { CITY_OTHER_LABEL, CITY_UNKNOWN_LABEL } from "./analytics-texts";
import { CityCellKind, cityViewOf, type CityCell } from "./city-derive";
import type { CityRow } from "./traffic-types";

const person = (city: string, total: number | null): CityRow => ({
  city,
  column: CityColumn.Person,
  total,
});
const bot = (city: string, total: number | null): CityRow => ({
  city,
  column: CityColumn.Bots,
  total,
});
const other = (column: CityColumn, total: number): CityRow => ({
  city: RenderCityBucket.Other,
  column,
  total,
});

const value = (cell: CityCell) => (cell.kind === CityCellKind.Value ? cell.value : null);
const cellOf = (kind: CityCell["kind"]) => ({ kind }) as CityCell;

describe("cityViewOf on server-masked rows", () => {
  it("renders visible cities and the server remainder as Outras cidades", () => {
    const view = cityViewOf([person("A", 20), person("B", 7), other(CityColumn.Person, 6)]);
    expect(view.rows.map((row) => row.key)).toEqual(["A", "B"]);
    expect(view.other?.label).toBe(CITY_OTHER_LABEL);
    expect(value(view.other?.person ?? cellOf(CityCellKind.Small))).toBe(6);
  });

  it("has no Outras cidades row when the server sends no remainder", () => {
    const view = cityViewOf([person("A", 20), person("B", 7)]);
    expect(view.other).toBeNull();
  });

  it("shows a withheld cell next to a visible one as hidden and hides the row total", () => {
    const view = cityViewOf([person("A", 20), bot("A", null), bot("B", 50), person("B", 30)]);
    const rowA = view.rows.find((row) => row.key === "A");
    expect(rowA?.person).toEqual({ kind: CityCellKind.Value, value: 20 });
    expect(rowA?.bots.kind).toBe(CityCellKind.Hidden);
    expect(rowA?.total.kind).toBe(CityCellKind.Hidden);
    const rowB = view.rows.find((row) => row.key === "B");
    expect(rowB?.total).toEqual({ kind: CityCellKind.Value, value: 80 });
  });

  it("labels ~unknown", () => {
    const view = cityViewOf([person(RenderCityBucket.Unknown, 12)]);
    expect(view.rows[0]?.label).toBe(CITY_UNKNOWN_LABEL);
  });

  it("sums repeated rows of one column", () => {
    const view = cityViewOf([person("A", 6), person("A", 4), bot("A", 7)]);
    expect(view.rows[0]?.person).toEqual({ kind: CityCellKind.Value, value: 10 });
    expect(view.rows[0]?.total).toEqual({ kind: CityCellKind.Value, value: 17 });
  });

  it("returns an empty view without rows", () => {
    const view = cityViewOf([]);
    expect(view.rows).toEqual([]);
    expect(view.other).toBeNull();
  });
});

describe("cityViewOf defence in depth against unmasked input", () => {
  it("masks 4, shows 5 and folds small cities with a top-up", () => {
    const view = cityViewOf([person("A", 20), person("B", 7), person("C", 3)]);
    expect(view.rows.map((row) => row.key)).toEqual(["A"]);
    expect(value(view.other?.person ?? cellOf(CityCellKind.Small))).toBe(10);
    const exact = cityViewOf([person("Lisboa", 5), person("Faro", 9)]);
    expect(exact.rows.map((row) => row.label)).toEqual(["Faro", "Lisboa"]);
  });

  it("always folds ~other", () => {
    const view = cityViewOf([person("A", 20), person(RenderCityBucket.Other, 30)]);
    expect(view.rows.map((row) => row.key)).toEqual(["A"]);
    expect(value(view.other?.person ?? cellOf(CityCellKind.Small))).toBe(30);
  });

  it("keeps the remainder small when nothing else can be folded", () => {
    const view = cityViewOf([person("A", 3)]);
    expect(view.rows).toEqual([]);
    expect(view.other?.person.kind).toBe(CityCellKind.Small);
    expect(view.other?.total.kind).toBe(CityCellKind.Small);
  });

  it("never lets Outras cidades sit between 1 and 4 unless everything is folded", () => {
    let seed = 12345;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    const columns = [CityColumn.Person, CityColumn.Bots];
    for (let round = 0; round < 500; round += 1) {
      const rows: CityRow[] = [];
      const cities = 1 + (next() % 8);
      for (let index = 0; index < cities; index += 1) {
        const city = index === 0 && next() % 3 === 0 ? RenderCityBucket.Other : `city${index}`;
        for (const column of columns) {
          if (next() % 2 === 0) rows.push({ city, column, total: 1 + (next() % 12) });
        }
      }
      const view = cityViewOf(rows);
      const shownPerson = view.rows.some((row) => (value(row.person) ?? 0) > 0);
      const shownBots = view.rows.some((row) => (value(row.bots) ?? 0) > 0);
      for (const [cell, shown] of [
        [view.other?.person, shownPerson],
        [view.other?.bots, shownBots],
      ] as const) {
        if (!cell) continue;
        if (cell.kind === CityCellKind.Small) expect(shown).toBe(false);
        else expect(value(cell)).not.toBeNull();
      }
    }
  });
});
