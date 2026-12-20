import { isSmallCell } from "@/lib/analytics/overview/cells";
import { CountryBucket } from "@/lib/analytics/overview/country-constants";
import {
  countryRowsOf,
  countryLabelOf,
  topPeopleCountriesOf,
} from "@/lib/analytics/overview/country-derive";
import { KIND_LABEL } from "@/lib/analytics/overview/analytics-texts";
import {
  MIN_HUMAN_RENDERS,
  crawlerRowsOf,
  dayRowsOf,
  type TrafficSummary,
} from "@/lib/analytics/overview/derive";
import type { FunnelRow } from "@/lib/analytics/overview/funnel-types";
import {
  OVERVIEW_BOT_DAY_BODY,
  OVERVIEW_BOT_DAY_LINK,
  OVERVIEW_COUNTRY_MISSING_BODY,
  OVERVIEW_COUNTRY_MISSING_LINK,
  OVERVIEW_COUNTRY_MISSING_TITLE,
  OVERVIEW_NOT_FOUND_BODY,
  OVERVIEW_NOT_FOUND_LINK,
  overviewBotDayBodyOf,
  overviewBotDayTitleOf,
  overviewBotPeakOf,
  overviewBotShareHintOf,
  overviewNotFoundBodyOf,
  overviewNotFoundTitleOf,
  overviewPaidHintOf,
} from "@/lib/analytics/overview/overview-texts";
import {
  botDayAlertOf,
  notFoundAlertOf,
  safeShareBps,
  shareTextOf,
  wholePercentOf,
} from "@/lib/analytics/overview/traffic-rules";
import type { TrafficRow } from "@/lib/analytics/overview/traffic-types";
import { RenderActor } from "@/lib/shared/analytics/render-constants";
import { fillMissingDays } from "./chart-data";
import { decimalOf, dayMonthOf, geoCellOf, ptDecimalOf } from "./format";

export const OVERVIEW_COUNTRIES_LIMIT = 3;
export const OVERVIEW_CRAWLER_KINDS_LIMIT = 4;

export const OverviewAlertKind = {
  NotFound: "notFound",
  BotDay: "botDay",
  CountryMissing: "countryMissing",
} as const;
export type OverviewAlertKind = (typeof OverviewAlertKind)[keyof typeof OverviewAlertKind];

export const AlertSeverity = {
  Critical: "critical",
  Warning: "warning",
  Info: "info",
} as const;
export type AlertSeverity = (typeof AlertSeverity)[keyof typeof AlertSeverity];

export type OverviewAlertLink = {
  to: "/admin/analytics/traffic" | "/admin/analytics/crawlers" | "/admin/analytics/countries";
  label: string;
};

export type OverviewAlert = {
  kind: OverviewAlertKind;
  severity: AlertSeverity;
  title: string;
  body: string;
  link: OverviewAlertLink;
};

const percentTextOf = (part: number, total: number) => {
  const bps = safeShareBps(part, total);
  return bps === null ? null : wholePercentOf(bps);
};

export const countryMissingOf = (rows: readonly TrafficRow[]) => {
  let located = 0;
  let missing = 0;
  for (const row of countryRowsOf(rows)) {
    if (row.code === CountryBucket.Unknown || row.code === CountryBucket.Missing) {
      missing += row.person;
    } else if (row.code !== CountryBucket.Tor) {
      located += row.person;
    }
  }
  return located === 0 && missing >= MIN_HUMAN_RENDERS;
};

export const overviewAlertsOf = (rows: readonly TrafficRow[]): OverviewAlert[] => {
  const alerts: OverviewAlert[] = [];
  const notFound = notFoundAlertOf(rows);
  if (notFound) {
    const percent = percentTextOf(notFound.notFound, notFound.humans);
    alerts.push({
      kind: OverviewAlertKind.NotFound,
      severity: AlertSeverity.Critical,
      title: overviewNotFoundTitleOf(percent),
      body:
        percent === null
          ? OVERVIEW_NOT_FOUND_BODY
          : overviewNotFoundBodyOf(decimalOf(notFound.notFound), decimalOf(notFound.humans)),
      link: { to: "/admin/analytics/traffic", label: OVERVIEW_NOT_FOUND_LINK },
    });
  }
  const botDay = botDayAlertOf(rows);
  if (botDay) {
    const percent = percentTextOf(botDay.bots, botDay.total);
    alerts.push({
      kind: OverviewAlertKind.BotDay,
      severity: AlertSeverity.Warning,
      title: overviewBotDayTitleOf(dayMonthOf(botDay.day)),
      body:
        percent === null
          ? OVERVIEW_BOT_DAY_BODY
          : overviewBotDayBodyOf(decimalOf(botDay.bots), percent),
      link: { to: "/admin/analytics/crawlers", label: OVERVIEW_BOT_DAY_LINK },
    });
  }
  if (countryMissingOf(rows)) {
    alerts.push({
      kind: OverviewAlertKind.CountryMissing,
      severity: AlertSeverity.Info,
      title: OVERVIEW_COUNTRY_MISSING_TITLE,
      body: OVERVIEW_COUNTRY_MISSING_BODY,
      link: { to: "/admin/analytics/countries", label: OVERVIEW_COUNTRY_MISSING_LINK },
    });
  }
  return alerts;
};

export type BotPeak = { day: string; text: string };

export const botPeakOf = (rows: readonly TrafficRow[]): BotPeak | null => {
  const botDay = botDayAlertOf(rows);
  if (!botDay) return null;
  const percent = percentTextOf(botDay.bots, botDay.total);
  return percent === null
    ? null
    : { day: botDay.day, text: overviewBotPeakOf(dayMonthOf(botDay.day), percent) };
};

export type HumanSpark = { values: number[]; first: string; last: string };

export const humanSparkOf = (rows: readonly TrafficRow[]): HumanSpark | null => {
  const cells = fillMissingDays(
    dayRowsOf(rows).map((entry) => ({ day: entry.day, values: { human: entry.human } })),
  );
  const first = cells[0];
  const last = cells[cells.length - 1];
  if (!first || !last) return null;
  return {
    values: cells.map((cell) => {
      const value = cell.values?.["human"] ?? 0;
      return isSmallCell(value) ? 0 : value;
    }),
    first: dayMonthOf(first.day),
    last: dayMonthOf(last.day),
  };
};

export const sparklinePointsOf = (
  values: readonly number[],
  width: number,
  height: number,
  pad: number,
): string => {
  if (values.length === 0) return "";
  const max = Math.max(1, ...values);
  const step = values.length === 1 ? 0 : (width - pad * 2) / (values.length - 1);
  return values
    .map((value, index) => {
      const x = pad + index * step;
      const y = height - pad - (value / max) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
};

export const botShareKpiOf = (summary: Pick<TrafficSummary, "bots" | "total">) => ({
  value: ptDecimalOf(shareTextOf(summary.bots, summary.total)),
  hint:
    safeShareBps(summary.bots, summary.total) === null
      ? null
      : overviewBotShareHintOf(decimalOf(summary.bots), decimalOf(summary.total)),
});

export const paidHintOf = (total: Pick<FunnelRow, "checkoutBegin" | "paid">): string | null =>
  total.checkoutBegin > 0 && !isSmallCell(total.checkoutBegin) && !isSmallCell(total.paid)
    ? overviewPaidHintOf(decimalOf(total.checkoutBegin))
    : null;

export const funnelBarItemsOf = (
  total: Pick<FunnelRow, "addToBag" | "checkoutBegin" | "paid">,
  labels: { bag: string; started: string; paid: string },
) => [
  { key: "bag", label: labels.bag, value: total.addToBag },
  { key: "checkout", label: labels.started, value: total.checkoutBegin },
  { key: "paid", label: labels.paid, value: total.paid },
];

export const crawlerKindItemsOf = (rows: readonly TrafficRow[]) =>
  crawlerRowsOf(rows).map((row) => ({
    key: row.kind,
    label: KIND_LABEL[row.kind],
    value: row.total,
  }));

export const crawlerBotTotalOf = (rows: readonly TrafficRow[]) =>
  rows.reduce((sum, row) => (row.actor === RenderActor.LikelyHuman ? sum : sum + row.total), 0);

export const topCountryLinesOf = (rows: readonly TrafficRow[]) =>
  topPeopleCountriesOf(rows)
    .slice(0, OVERVIEW_COUNTRIES_LIMIT)
    .map((country) => ({
      code: country.code,
      label: countryLabelOf(country.code),
      text: geoCellOf(country.renders),
    }));
