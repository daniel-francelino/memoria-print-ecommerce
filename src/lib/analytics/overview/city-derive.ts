import { CityColumn, RenderCityBucket } from "@/lib/shared/analytics/render-constants";
import { CITY_OTHER_LABEL, CITY_UNKNOWN_LABEL } from "./analytics-texts";
import type { CityRow } from "./traffic-types";

export const CityCellKind = {
  Value: "value",
  Hidden: "hidden",
} as const;
export type CityCellKind = (typeof CityCellKind)[keyof typeof CityCellKind];

export type CityCell =
  { kind: typeof CityCellKind.Value; value: number } | { kind: typeof CityCellKind.Hidden };

export type CityDisplayRow = {
  key: string;
  label: string;
  person: CityCell;
  bots: CityCell;
  total: CityCell;
};

export type CityView = {
  rows: CityDisplayRow[];
  other: CityDisplayRow | null;
};

type Entry = { key: string; value: number };
type ColumnFold = { cells: Map<string, CityCell>; folded: number };

const valueCell = (value: number): CityCell => ({ kind: CityCellKind.Value, value });
const HIDDEN: CityCell = { kind: CityCellKind.Hidden };

const foldColumn = (entries: readonly Entry[], withheld: ReadonlySet<string>): ColumnFold => {
  const cells = new Map<string, CityCell>();
  for (const key of withheld) cells.set(key, HIDDEN);
  let folded = 0;
  for (const entry of entries) {
    if (entry.key === RenderCityBucket.Other) {
      folded += entry.value;
    } else {
      cells.set(entry.key, valueCell(entry.value));
    }
  }
  return { cells, folded };
};

const totalCellOf = (person: CityCell, bots: CityCell, truth: number): CityCell =>
  person.kind === CityCellKind.Value && bots.kind === CityCellKind.Value
    ? valueCell(truth)
    : HIDDEN;

const labelOf = (key: string) => (key === RenderCityBucket.Unknown ? CITY_UNKNOWN_LABEL : key);

const shownOf = (cell: CityCell) => (cell.kind === CityCellKind.Value ? cell.value : 0);

export const cityViewOf = (rows: readonly CityRow[]): CityView => {
  const entries: Record<CityColumn, Map<string, number>> = {
    [CityColumn.Person]: new Map(),
    [CityColumn.Bots]: new Map(),
  };
  const withheld: Record<CityColumn, Set<string>> = {
    [CityColumn.Person]: new Set(),
    [CityColumn.Bots]: new Set(),
  };
  for (const row of rows) {
    if (row.total === null) {
      withheld[row.column].add(row.city);
      continue;
    }
    const column = entries[row.column];
    column.set(row.city, (column.get(row.city) ?? 0) + row.total);
  }
  const toEntries = (map: Map<string, number>): Entry[] =>
    [...map.entries()].map(([key, value]) => ({ key, value }));
  const person = foldColumn(toEntries(entries[CityColumn.Person]), withheld[CityColumn.Person]);
  const bots = foldColumn(toEntries(entries[CityColumn.Bots]), withheld[CityColumn.Bots]);

  const keys = new Set<string>([
    ...entries[CityColumn.Person].keys(),
    ...entries[CityColumn.Bots].keys(),
  ]);
  keys.delete(RenderCityBucket.Other);
  const truthOf = (key: string) => ({
    person: entries[CityColumn.Person].get(key) ?? 0,
    bots: entries[CityColumn.Bots].get(key) ?? 0,
  });

  const display: CityDisplayRow[] = [];
  for (const key of keys) {
    const truth = truthOf(key);
    const personCell = person.cells.get(key) ?? valueCell(0);
    const botsCell = bots.cells.get(key) ?? valueCell(0);
    const showsValue = [personCell, botsCell].some(
      (cell) => cell.kind === CityCellKind.Value && cell.value > 0,
    );
    if (!showsValue) continue;
    display.push({
      key,
      label: labelOf(key),
      person: personCell,
      bots: botsCell,
      total: totalCellOf(personCell, botsCell, truth.person + truth.bots),
    });
  }
  display.sort(
    (a, b) =>
      shownOf(b.person) - shownOf(a.person) ||
      shownOf(b.bots) - shownOf(a.bots) ||
      a.key.localeCompare(b.key),
  );

  const otherPerson = valueCell(person.folded);
  const otherBots = valueCell(bots.folded);
  const otherTruth = person.folded + bots.folded;
  const other: CityDisplayRow | null =
    otherTruth === 0
      ? null
      : {
          key: RenderCityBucket.Other,
          label: CITY_OTHER_LABEL,
          person: otherPerson,
          bots: otherBots,
          total: totalCellOf(otherPerson, otherBots, otherTruth),
        };

  return { rows: display, other };
};
