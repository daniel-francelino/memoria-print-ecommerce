import { RenderActor } from "@/lib/shared/analytics/render-constants";
import { COUNTRY_BUCKET_LABEL } from "./analytics-texts";
import {
  COUNTRY_DISPLAY_TYPE,
  COUNTRY_LOCALE,
  CountryBucket,
  PER_100,
  PER_100_DIGITS_FACTOR,
  TOP_COUNTRIES_LIMIT,
  VisitorGroup,
} from "./country-constants";
import { GEO_MIN_CELL, isGeoSmallCell } from "@/lib/analytics/overview/cells";
import { MIN_HUMAN_RENDERS, ratioBps, sumOf } from "./derive";
import type { BagCountryRow, TrafficRow } from "./traffic-types";

export const groupOfActor = (actor: RenderActor): VisitorGroup => {
  if (actor === RenderActor.LikelyHuman) return VisitorGroup.Person;
  if (actor === RenderActor.AiUserFetch) return VisitorGroup.AiOnRequest;
  return VisitorGroup.Robot;
};

export const isCountryBucket = (code: string): code is CountryBucket =>
  Object.values<string>(CountryBucket).includes(code);

export type GroupCounts = { person: number; robot: number; ai: number; total: number };

const emptyCounts = (): GroupCounts => ({ person: 0, robot: 0, ai: 0, total: 0 });

const addTo = (counts: GroupCounts, actor: RenderActor, value: number) => {
  const group = groupOfActor(actor);
  if (group === VisitorGroup.Person) counts.person += value;
  else if (group === VisitorGroup.AiOnRequest) counts.ai += value;
  else counts.robot += value;
  counts.total += value;
};

export type CountryRow = GroupCounts & { code: string };

const byTotal = (a: CountryRow, b: CountryRow) => b.total - a.total || a.code.localeCompare(b.code);

export const countryRowsOf = (rows: readonly TrafficRow[]): CountryRow[] => {
  const groups = new Map<string, CountryRow>();
  for (const row of rows) {
    const entry = groups.get(row.country_code) ?? { code: row.country_code, ...emptyCounts() };
    addTo(entry, row.actor, row.total);
    groups.set(row.country_code, entry);
  }
  return [...groups.values()].sort(byTotal);
};

export type RankedCountry = { code: string; renders: number; shareBps: number | null };

const rankedOf = (
  countries: readonly CountryRow[],
  valueOf: (row: CountryRow) => number,
  eligible: (row: CountryRow) => boolean,
  limit: number,
): RankedCountry[] => {
  const all = sumOf(countries.map(valueOf));
  return countries
    .filter((row) => valueOf(row) > 0 && eligible(row))
    .map((row) => ({
      code: row.code,
      renders: valueOf(row),
      shareBps: ratioBps(valueOf(row), all),
    }))
    .sort((a, b) => b.renders - a.renders || a.code.localeCompare(b.code))
    .slice(0, limit);
};

export const topPeopleCountriesOf = (rows: readonly TrafficRow[]): RankedCountry[] =>
  rankedOf(
    countryRowsOf(rows),
    (row) => row.person,
    (row) => row.person >= GEO_MIN_CELL && !isCountryBucket(row.code),
    TOP_COUNTRIES_LIMIT,
  );

export const robotCountriesOf = (rows: readonly TrafficRow[]): RankedCountry[] =>
  rankedOf(
    countryRowsOf(rows),
    (row) => row.robot,
    () => true,
    Number.POSITIVE_INFINITY,
  );

export type CountryDayRow = GroupCounts & { day: string };

export const countryDaySeriesOf = (
  rows: readonly TrafficRow[],
  country: string | null,
): CountryDayRow[] => {
  const byDay = new Map<string, CountryDayRow>();
  for (const row of rows) {
    if (country !== null && row.country_code !== country) continue;
    const entry = byDay.get(row.day) ?? { day: row.day, ...emptyCounts() };
    addTo(entry, row.actor, row.total);
    byDay.set(row.day, entry);
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
};

export const countryCodesOf = (rows: readonly TrafficRow[]): string[] =>
  countryRowsOf(rows).map((row) => row.code);

export type InterestRow = { code: string; person: number; bag: number; per100: number };

export const interestRowsOf = (
  rows: readonly TrafficRow[],
  bag: readonly BagCountryRow[],
): InterestRow[] => {
  const bagByCountry = new Map<string, number>();
  for (const entry of bag) {
    bagByCountry.set(entry.country_code, (bagByCountry.get(entry.country_code) ?? 0) + entry.total);
  }
  return countryRowsOf(rows)
    .map((row) => ({ code: row.code, person: row.person, bag: bagByCountry.get(row.code) ?? 0 }))
    .filter(
      (row) =>
        row.person >= MIN_HUMAN_RENDERS && !isCountryBucket(row.code) && !isGeoSmallCell(row.bag),
    )
    .map((row) => ({
      ...row,
      per100:
        Math.round((row.bag * PER_100 * PER_100_DIGITS_FACTOR) / row.person) /
        PER_100_DIGITS_FACTOR,
    }))
    .sort((a, b) => b.per100 - a.per100 || b.person - a.person || a.code.localeCompare(b.code));
};

export const storeBagPer100Of = (
  rows: readonly TrafficRow[],
  bag: readonly BagCountryRow[],
): number | null => {
  const person = countryRowsOf(rows).reduce((sum, row) => sum + row.person, 0);
  if (person === 0) return null;
  const bagTotal = bag.reduce((sum, entry) => sum + entry.total, 0);
  return Math.round((bagTotal * PER_100 * PER_100_DIGITS_FACTOR) / person) / PER_100_DIGITS_FACTOR;
};

export const hasKnownCountryOf = (rows: readonly CountryRow[]): boolean =>
  rows.some((row) => !isCountryBucket(row.code) && row.total > 0);

const displayNameOf = (code: string): string | null => {
  try {
    const name = new Intl.DisplayNames([COUNTRY_LOCALE], { type: COUNTRY_DISPLAY_TYPE }).of(code);
    return name && name !== code ? name : null;
  } catch {
    return null;
  }
};

export const countryNameOf = (code: string): string => {
  if (isCountryBucket(code)) return COUNTRY_BUCKET_LABEL[code];
  return displayNameOf(code) ?? code;
};

export const countryLabelOf = (code: string): string => {
  if (isCountryBucket(code)) return COUNTRY_BUCKET_LABEL[code];
  const name = displayNameOf(code);
  return name ? `${name} (${code})` : code;
};
