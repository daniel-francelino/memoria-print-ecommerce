import { BASIS_POINTS, NO_VALUE, isSmallCell } from "@/lib/analytics/overview/cells";
import {
  FUNNEL_DROP_AFTER_BAG,
  FUNNEL_DROP_AFTER_CHECKOUT,
  FUNNEL_RATE_BAG_TO_CHECKOUT,
  FUNNEL_RATE_BAG_TO_PAID,
  FUNNEL_RATE_CHECKOUT_TO_PAID,
  FUNNEL_RATE_MASKED_HINT,
  funnelDropTextOf,
  funnelRateHintOf,
} from "@/lib/analytics/overview/funnel-texts";
import { abandonedOf, gateDropOf, type FunnelRow } from "@/lib/analytics/overview/funnel-types";
import { COL_BAG, COL_PAID, COL_STARTED } from "@/lib/analytics/overview/analytics-texts";
import { cellOf, percentOfBps } from "./format";

const PERCENT_SCALE = 100;

export const maskedRatioBps = (numerator: number, denominator: number): number | null =>
  denominator <= 0 || isSmallCell(numerator) || isSmallCell(denominator)
    ? null
    : Math.round((numerator * BASIS_POINTS) / denominator);

export const maskedRatioText = (numerator: number, denominator: number) =>
  percentOfBps(maskedRatioBps(numerator, denominator));

export const maskedAbandonedText = (row: Pick<FunnelRow, "checkoutBegin" | "paid">) =>
  isSmallCell(row.checkoutBegin) || isSmallCell(row.paid) ? NO_VALUE : cellOf(abandonedOf(row));

export const isGateVisible = (row: Pick<FunnelRow, "accountGateSeen" | "accountGateDone">) =>
  !isSmallCell(row.accountGateSeen) && !isSmallCell(row.accountGateDone);

export const maskedGateDropText = (row: FunnelRow) =>
  isGateVisible(row) ? String(gateDropOf(row)) : NO_VALUE;

export const maskedGateRateText = (row: FunnelRow) =>
  isGateVisible(row) ? maskedRatioText(gateDropOf(row), row.accountGateSeen) : NO_VALUE;

export type RateKpi = { key: string; label: string; value: string; hint: string | null };

const rateKpiOf = (key: string, label: string, numerator: number, denominator: number): RateKpi => {
  const bps = maskedRatioBps(numerator, denominator);
  if (bps !== null) {
    return {
      key,
      label,
      value: percentOfBps(bps),
      hint: funnelRateHintOf(numerator, denominator),
    };
  }
  return {
    key,
    label,
    value: NO_VALUE,
    hint: denominator > 0 ? FUNNEL_RATE_MASKED_HINT : null,
  };
};

export const rateKpisOf = (row: FunnelRow): RateKpi[] => [
  rateKpiOf("bag-checkout", FUNNEL_RATE_BAG_TO_CHECKOUT, row.checkoutBegin, row.addToBag),
  rateKpiOf("checkout-paid", FUNNEL_RATE_CHECKOUT_TO_PAID, row.paid, row.checkoutBegin),
  rateKpiOf("bag-paid", FUNNEL_RATE_BAG_TO_PAID, row.paid, row.addToBag),
];

export type FunnelStep = {
  key: string;
  label: string;
  text: string;
  masked: boolean;
  widthPercent: number;
  dropText: string | null;
};

const dropTextOf = (previous: number, current: number, reason: string): string | null => {
  if (previous <= 0 || current > previous || isSmallCell(previous) || isSmallCell(current)) {
    return null;
  }
  return funnelDropTextOf(percentOfBps(maskedRatioBps(previous - current, previous)), reason);
};

export const funnelStepsOf = (row: FunnelRow): FunnelStep[] => {
  const values = [row.addToBag, row.checkoutBegin, row.paid];
  const scale = Math.max(0, ...values.filter((value) => !isSmallCell(value)));
  const widthOf = (value: number) =>
    isSmallCell(value) || scale === 0 ? 0 : (value / scale) * PERCENT_SCALE;
  return [
    {
      key: "bag",
      label: COL_BAG,
      text: cellOf(row.addToBag),
      masked: isSmallCell(row.addToBag),
      widthPercent: widthOf(row.addToBag),
      dropText: dropTextOf(row.addToBag, row.checkoutBegin, FUNNEL_DROP_AFTER_BAG),
    },
    {
      key: "checkout",
      label: COL_STARTED,
      text: cellOf(row.checkoutBegin),
      masked: isSmallCell(row.checkoutBegin),
      widthPercent: widthOf(row.checkoutBegin),
      dropText: dropTextOf(row.checkoutBegin, row.paid, FUNNEL_DROP_AFTER_CHECKOUT),
    },
    {
      key: "paid",
      label: COL_PAID,
      text: cellOf(row.paid),
      masked: isSmallCell(row.paid),
      widthPercent: widthOf(row.paid),
      dropText: null,
    },
  ];
};

export const funnelStepsLabelOf = (steps: readonly FunnelStep[]) =>
  steps.map((step) => `${step.label} ${step.text}`);
