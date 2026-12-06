import { z } from "zod";
import {
  CITY_MAX_LENGTH,
  CityColumn,
  RenderActor,
  RenderKind,
  RenderSource,
} from "@/lib/shared/analytics/render-constants";
import { CountryBucket } from "./country-constants";

export const ANALYTICS_PERIOD_DAYS = [7, 30, 90, 365] as const;
export type AnalyticsPeriodDays = (typeof ANALYTICS_PERIOD_DAYS)[number];
export const DEFAULT_ANALYTICS_DAYS: AnalyticsPeriodDays = 30;

const MS_PER_DAY = 86_400_000;
const DATE_LENGTH = 10;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const analyticsPeriodInput = z.object({
  days: z
    .number()
    .int()
    .refine((value) => ANALYTICS_PERIOD_DAYS.some((allowed) => allowed === value)),
});

export const analyticsRangeOf = (now: Date, days: number) => {
  const day = (value: number) => new Date(value).toISOString().slice(0, DATE_LENGTH);
  return { from: day(now.getTime() - (days - 1) * MS_PER_DAY), to: day(now.getTime()) };
};

const total = z.number().int().min(0);
const ruleVersions = z.array(z.number().int().min(0));
const kind = z.nativeEnum(RenderKind);
const actor = z.nativeEnum(RenderActor);
const sourceClass = z.nativeEnum(RenderSource);
const country = z.string().regex(/^([A-Z]{2}|T1)$/);
const uuid = z.string().uuid();

export const trafficReportSchema = z.object({
  rule_versions: ruleVersions,
  rows: z.array(
    z.object({
      day: z.string().regex(DATE_PATTERN),
      country_code: country,
      kind,
      actor,
      total,
    }),
  ),
});

export const sourcesReportSchema = z.object({
  rule_versions: ruleVersions,
  rows: z.array(
    z.object({
      country_code: country,
      source_class: sourceClass,
      ref_host: z.string(),
      utm_source: z.string(),
      utm_medium: z.string(),
      total,
    }),
  ),
});

export const itemsReportSchema = z.object({
  rule_versions: ruleVersions,
  counters_since: z.string().regex(DATE_PATTERN).nullable(),
  products: z.array(z.object({ id: uuid, name: z.string() })),
  collections: z.array(z.object({ id: uuid, slug: z.string(), name: z.string() })),
  renders: z.array(
    z.object({
      product_id: uuid.nullable(),
      collection_id: uuid.nullable(),
      actor,
      total,
    }),
  ),
  add_to_bag: z.array(z.object({ product_id: uuid, total })),
  checkouts: z.array(z.object({ product_id: uuid, started: total, paid: total })),
});

export const bagCountryReportSchema = z.object({
  counters_since: z.string().regex(DATE_PATTERN).nullable(),
  rows: z.array(z.object({ country_code: country, total })),
});

const CITY_COUNTRY_PATTERN = /^[A-Z]{2}$/;
const NON_CITY_COUNTRIES: readonly string[] = [CountryBucket.Unknown, CountryBucket.Missing];

export const cityPeriodInput = analyticsPeriodInput.extend({
  country: z
    .string()
    .regex(CITY_COUNTRY_PATTERN)
    .refine((value) => !NON_CITY_COUNTRIES.includes(value)),
});

export const cityReportSchema = z.object({
  enabled: z.boolean(),
  cities_since: z.string().regex(DATE_PATTERN).nullable(),
  rule_versions: ruleVersions,
  rows: z.array(
    z.object({
      city: z
        .string()
        .min(1)
        .refine((value) => [...value].length <= CITY_MAX_LENGTH),
      column: z.nativeEnum(CityColumn),
      total: z.number().int().min(1).nullable(),
    }),
  ),
});

export type CityReport = z.infer<typeof cityReportSchema>;
export type CityRow = CityReport["rows"][number];
export type BagCountryReport = z.infer<typeof bagCountryReportSchema>;
export type BagCountryRow = BagCountryReport["rows"][number];
export type TrafficReport = z.infer<typeof trafficReportSchema>;
export type TrafficRow = TrafficReport["rows"][number];
export type SourcesReport = z.infer<typeof sourcesReportSchema>;
export type SourcesRow = SourcesReport["rows"][number];
export type ItemsReport = z.infer<typeof itemsReportSchema>;

export type RenderStatus = { enabled: boolean };
