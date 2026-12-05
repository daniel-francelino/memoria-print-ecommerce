import { z } from "zod";

export const OPS_PANEL_DAYS = 30;
export const POD_QUALITY_ALERT_PER_100 = 2;
export const DIVERGENCE_ALERT_BPS = 500;
export const DIVERGENCE_ALERT_MIN_CENTS = 100;
export const OPS_PERCENT_BASE = 100;
export const OPS_BASIS_POINTS_BASE = 10_000;

const countrySchema = z.string().regex(/^[A-Z]{2}$/);
const currencySchema = z.string().regex(/^[A-Z]{3}$/);
const cents = z.number().int();
const count = z.number().int().min(0);

export const marginRowsSchema = z.array(
  z.object({
    country_code: countrySchema,
    order_currency: currencySchema,
    cost_currency: currencySchema,
    delivered_orders: count,
    in_production: count,
    revenue_cents: cents,
    refunded_cents: cents,
    lost_dispute_cents: cents,
    billed_cents: cents,
    expected_cents: cents,
    reprint_cost_cents: cents,
    reprint_attempts: count,
    estimated_orders: count,
    unknown_cost_orders: count,
    margin_cents: cents.nullable(),
  }),
);

export const conversionRowsSchema = z.array(
  z.object({
    country_code: countrySchema,
    visitors: count,
    paid_orders: count,
    checkouts: count,
    paid_counted: count,
  }),
);

export const qualityRowsSchema = z.array(
  z.object({
    country_code: countrySchema,
    orders: count,
    problem_orders: count,
    reprints: count,
    exceptions: count,
  }),
);

export const divergenceSchema = z.object({
  rows: z.array(
    z.object({
      order_number: z.string(),
      attempt_no: z.number().int().min(1),
      country_code: countrySchema,
      currency: currencySchema,
      expected_cents: cents,
      billed_cents: cents,
      diff_cents: cents,
    }),
  ),
  destinations: z.array(
    z.object({
      country_code: countrySchema,
      currency: currencySchema,
      attempts: count,
      expected_cents: cents,
      billed_cents: cents,
      diff_cents: cents,
      alert: z.boolean(),
    }),
  ),
  without_actual: count,
  without_quote: count,
});

export type MarginRow = z.infer<typeof marginRowsSchema>[number];
export type ConversionRow = z.infer<typeof conversionRowsSchema>[number];
export type QualityRow = z.infer<typeof qualityRowsSchema>[number];
export type Divergence = z.infer<typeof divergenceSchema>;
export type DivergenceRow = Divergence["rows"][number];
export type DivergenceDestination = Divergence["destinations"][number];

export type OpsPanels = {
  margin: MarginRow[];
  conversion: ConversionRow[];
  quality: QualityRow[];
  divergence: Divergence;
};

export const conversionBpsOf = (row: Pick<ConversionRow, "checkouts" | "paid_counted">) =>
  row.checkouts > 0 ? Math.round((row.paid_counted * OPS_BASIS_POINTS_BASE) / row.checkouts) : null;

export const conversionInconsistentOf = (row: Pick<ConversionRow, "checkouts" | "paid_counted">) =>
  row.paid_counted > row.checkouts;

export const problemsPer100Of = (row: Pick<QualityRow, "orders" | "problem_orders">) =>
  row.orders > 0 ? (row.problem_orders * OPS_PERCENT_BASE) / row.orders : null;

export const qualityAlertOf = (row: Pick<QualityRow, "orders" | "problem_orders">) => {
  const per100 = problemsPer100Of(row);
  return per100 !== null && per100 > POD_QUALITY_ALERT_PER_100;
};

export const marginBpsOf = (row: Pick<MarginRow, "margin_cents" | "revenue_cents">) =>
  row.margin_cents !== null && row.revenue_cents > 0
    ? Math.round((row.margin_cents * OPS_BASIS_POINTS_BASE) / row.revenue_cents)
    : null;

export const divergenceAlertDestinationsOf = (destinations: DivergenceDestination[]) =>
  destinations.filter((destination) => destination.alert);

export const pluralOf = (amount: number, singular: string, plural: string) =>
  amount === 1 ? singular : plural;
