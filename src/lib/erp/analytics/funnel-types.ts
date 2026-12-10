import { z } from "zod";
import { AnalyticsEvent, type AnalyticsEventValue } from "@/lib/shared/analytics/events";

export const FUNNEL_DAYS = 30;
export const FUNNEL_BASIS_POINTS = 10_000;
const MS_PER_DAY = 86_400_000;
const DATE_LENGTH = 10;

const eventSchema = z.enum([
  AnalyticsEvent.ProductView,
  AnalyticsEvent.AddToBag,
  AnalyticsEvent.CheckoutBegin,
  AnalyticsEvent.Paid,
  AnalyticsEvent.AccountGateSeen,
  AnalyticsEvent.AccountGateDone,
]);

export const funnelReportSchema = z.object({
  counters_since: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  rows: z.array(
    z.object({
      country_code: z.string().regex(/^[A-Z]{2}$/),
      event: eventSchema,
      total: z.number().int().min(0),
    }),
  ),
});

export type FunnelReport = z.infer<typeof funnelReportSchema>;
export type FunnelReportRows = FunnelReport["rows"];

export type FunnelRow = {
  countryCode: string;
  productViews: number;
  addToBag: number;
  checkoutBegin: number;
  paid: number;
  accountGateSeen: number;
  accountGateDone: number;
};

const FIELD_OF: Record<AnalyticsEventValue, keyof Omit<FunnelRow, "countryCode">> = {
  [AnalyticsEvent.ProductView]: "productViews",
  [AnalyticsEvent.AddToBag]: "addToBag",
  [AnalyticsEvent.CheckoutBegin]: "checkoutBegin",
  [AnalyticsEvent.Paid]: "paid",
  [AnalyticsEvent.AccountGateSeen]: "accountGateSeen",
  [AnalyticsEvent.AccountGateDone]: "accountGateDone",
};

const emptyRow = (countryCode: string): FunnelRow => ({
  countryCode,
  productViews: 0,
  addToBag: 0,
  checkoutBegin: 0,
  paid: 0,
  accountGateSeen: 0,
  accountGateDone: 0,
});

export const funnelRowsOf = (report: FunnelReportRows): FunnelRow[] => {
  const byCountry = new Map<string, FunnelRow>();
  for (const entry of report) {
    const row = byCountry.get(entry.country_code) ?? emptyRow(entry.country_code);
    row[FIELD_OF[entry.event]] += entry.total;
    byCountry.set(entry.country_code, row);
  }
  return [...byCountry.values()].sort((a, b) => a.countryCode.localeCompare(b.countryCode));
};

export const funnelTotalOf = (rows: readonly FunnelRow[]): FunnelRow =>
  rows.reduce<FunnelRow>(
    (sum, row) => ({
      countryCode: sum.countryCode,
      productViews: sum.productViews + row.productViews,
      addToBag: sum.addToBag + row.addToBag,
      checkoutBegin: sum.checkoutBegin + row.checkoutBegin,
      paid: sum.paid + row.paid,
      accountGateSeen: sum.accountGateSeen + row.accountGateSeen,
      accountGateDone: sum.accountGateDone + row.accountGateDone,
    }),
    emptyRow(""),
  );

export const ratioBps = (numerator: number, denominator: number): number | null =>
  denominator > 0 ? Math.round((numerator * FUNNEL_BASIS_POINTS) / denominator) : null;

export const paidExceedsStartedOf = (row: Pick<FunnelRow, "checkoutBegin" | "paid">) =>
  row.paid > row.checkoutBegin;

export const abandonedOf = (row: Pick<FunnelRow, "checkoutBegin" | "paid">) =>
  Math.max(0, row.checkoutBegin - row.paid);

export const gateDropOf = (row: Pick<FunnelRow, "accountGateSeen" | "accountGateDone">) =>
  Math.max(0, row.accountGateSeen - row.accountGateDone);

export const funnelRangeOf = (now: Date) => {
  const day = (value: number) => new Date(value).toISOString().slice(0, DATE_LENGTH);
  return { from: day(now.getTime() - (FUNNEL_DAYS - 1) * MS_PER_DAY), to: day(now.getTime()) };
};
