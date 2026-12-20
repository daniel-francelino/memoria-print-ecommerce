import { isGeoSmallCell } from "@/lib/analytics/overview/cells";
import {
  CENTROID_LAT_INDEX,
  CENTROID_LNG_INDEX,
  centroidOf,
} from "@/lib/analytics/overview/country-centroids";
import { isCountryBucket } from "@/lib/analytics/overview/country-derive";

export const GlobeMetric = {
  Visits: "visits",
  Paid: "paid",
} as const;
export type GlobeMetric = (typeof GlobeMetric)[keyof typeof GlobeMetric];

export const MARKER_SIZE_MIN = 0.03;
export const MARKER_SIZE_MAX = 0.12;

export type GlobeVisitRow = { code: string; person: number };
export type GlobePaidRow = { countryCode: string; paid: number };

export type GlobeMarker = {
  code: string;
  location: [number, number];
  size: number;
  value: number;
};

type Entry = CountryTotal;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const entriesOf = (
  visitRows: readonly GlobeVisitRow[],
  paidRows: readonly GlobePaidRow[],
  metric: GlobeMetric,
): Entry[] =>
  metric === GlobeMetric.Visits
    ? visitRows.map((row) => ({ code: row.code, value: row.person }))
    : paidRows.map((row) => ({ code: row.countryCode, value: row.paid }));

export type CountryTotal = { code: string; value: number };

export const visibleCountryTotalsOf = (
  visitRows: readonly GlobeVisitRow[],
  paidRows: readonly GlobePaidRow[],
  metric: GlobeMetric,
  isKnown: (code: string) => boolean,
): CountryTotal[] => {
  const totals = new Map<string, number>();
  for (const entry of entriesOf(visitRows, paidRows, metric)) {
    if (isCountryBucket(entry.code)) continue;
    if (!isKnown(entry.code)) continue;
    totals.set(entry.code, (totals.get(entry.code) ?? 0) + entry.value);
  }
  return [...totals.entries()]
    .filter(([, value]) => Number.isFinite(value) && value > 0 && !isGeoSmallCell(value))
    .map(([code, value]) => ({ code, value }))
    .sort((a, b) => b.value - a.value || a.code.localeCompare(b.code));
};

export const globeMarkersOf = (
  visitRows: readonly GlobeVisitRow[],
  paidRows: readonly GlobePaidRow[],
  metric: GlobeMetric,
): GlobeMarker[] => {
  const visible = visibleCountryTotalsOf(
    visitRows,
    paidRows,
    metric,
    (code) => centroidOf(code) !== undefined,
  );
  const max = visible.reduce((highest, entry) => Math.max(highest, entry.value), 0);
  return visible.flatMap((entry) => {
    const centroid = centroidOf(entry.code);
    if (!centroid) return [];
    const size = clamp(MARKER_SIZE_MAX * (entry.value / max), MARKER_SIZE_MIN, MARKER_SIZE_MAX);
    return [
      {
        code: entry.code,
        location: [centroid[CENTROID_LAT_INDEX], centroid[CENTROID_LNG_INDEX]],
        size,
        value: entry.value,
      },
    ];
  });
};
