import {
  visibleCountryTotalsOf,
  type CountryTotal,
  type GlobeMetric,
  type GlobePaidRow,
  type GlobeVisitRow,
} from "./globe-markers";
import { TILE_COLUMN_INDEX, TILE_ROW_INDEX, tileCellOf } from "./tile-map-layout";

export const TILE_LEVELS = 4;

export type TileLevel = 1 | 2 | 3 | 4;

export type Tile = {
  code: string;
  column: number;
  row: number;
  value: number;
  level: TileLevel;
};

export type TileMap = {
  tiles: Tile[];
  unplaced: CountryTotal[];
  max: number;
};

export const tileLevelOf = (value: number, max: number): TileLevel => {
  if (max <= 0 || value <= 0) return 1;
  const level = Math.ceil((value / max) * TILE_LEVELS);
  return Math.min(TILE_LEVELS, Math.max(1, level)) as TileLevel;
};

export const tileMapOf = (
  visitRows: readonly GlobeVisitRow[],
  paidRows: readonly GlobePaidRow[],
  metric: GlobeMetric,
): TileMap => {
  const totals = visibleCountryTotalsOf(visitRows, paidRows, metric, () => true);
  const max = totals.reduce((highest, entry) => Math.max(highest, entry.value), 0);
  const tiles: Tile[] = [];
  const unplaced: CountryTotal[] = [];
  for (const entry of totals) {
    const cell = tileCellOf(entry.code);
    if (!cell) {
      unplaced.push(entry);
      continue;
    }
    tiles.push({
      code: entry.code,
      column: cell[TILE_COLUMN_INDEX],
      row: cell[TILE_ROW_INDEX],
      value: entry.value,
      level: tileLevelOf(entry.value, max),
    });
  }
  return { tiles, unplaced, max };
};
