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
  overviewBotShareHintOf,
  overviewPaidHintOf,
} from "@/lib/analytics/overview/overview-texts";
import { botDayAlertTitle, notFoundAlertTitle } from "@/lib/analytics/overview/traffic-texts";
import {
  botDayAlertOf,
  notFoundAlertOf,
  safeShareBps,
  shareTextOf,
  wholePercentOf,
} from "@/lib/analytics/overview/traffic-rules";
import type { TrafficRow } from "@/lib/analytics/overview/traffic-types";
import { RenderActor } from "@/lib/shared/analytics/render-constants";
import { decimalOf, formatDayOf, geoCellOf } from "./format";

export const OVERVIEW_COUNTRIES_LIMIT = 3;
export const OVERVIEW_CRAWLER_KINDS_LIMIT = 4;

export const OverviewAlertKind = {
  NotFound: "notFound",
  BotDay: "botDay",
  CountryMissing: "countryMissing",
} as const;
export type OverviewAlertKind = (typeof OverviewAlertKind)[keyof typeof OverviewAlertKind];

export type OverviewAlertLink = {
  to: "/admin/analytics/crawlers" | "/admin/analytics/countries";
  label: string;
};

export type OverviewAlert = {
  kind: OverviewAlertKind;
  title: string;
  body: string;
  link: OverviewAlertLink | null;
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
    const counts =
      percent === null
        ? null
        : {
            notFound: decimalOf(notFound.notFound),
            humans: decimalOf(notFound.humans),
            percent,
          };
    alerts.push({
      kind: OverviewAlertKind.NotFound,
      title: notFoundAlertTitle(counts),
      body: OVERVIEW_NOT_FOUND_BODY,
      link: null,
    });
  }
  const botDay = botDayAlertOf(rows);
  if (botDay) {
    alerts.push({
      kind: OverviewAlertKind.BotDay,
      title: botDayAlertTitle(formatDayOf(botDay.day), percentTextOf(botDay.bots, botDay.total)),
      body: OVERVIEW_BOT_DAY_BODY,
      link: { to: "/admin/analytics/crawlers", label: OVERVIEW_BOT_DAY_LINK },
    });
  }
  if (countryMissingOf(rows)) {
    alerts.push({
      kind: OverviewAlertKind.CountryMissing,
      title: OVERVIEW_COUNTRY_MISSING_TITLE,
      body: OVERVIEW_COUNTRY_MISSING_BODY,
      link: { to: "/admin/analytics/countries", label: OVERVIEW_COUNTRY_MISSING_LINK },
    });
  }
  return alerts;
};

export const botShareKpiOf = (summary: Pick<TrafficSummary, "bots" | "total">) => ({
  value: shareTextOf(summary.bots, summary.total),
  hint:
    safeShareBps(summary.bots, summary.total) === null
      ? null
      : overviewBotShareHintOf(decimalOf(summary.bots), decimalOf(summary.total)),
});

export const paidHintOf = (
  chip: string,
  total: Pick<FunnelRow, "checkoutBegin" | "paid">,
): string =>
  total.checkoutBegin > 0 && !isSmallCell(total.checkoutBegin) && !isSmallCell(total.paid)
    ? overviewPaidHintOf(chip, String(total.paid), String(total.checkoutBegin))
    : chip;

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
