import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, CalendarDays, FileText } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
  BOT_SHARE_LABEL,
  COL_BOTS,
  COL_BOT_SHARE,
  COL_DAY,
  COL_HUMAN,
  COL_TOTAL,
  KIND_LABEL,
  RULES_MIXED,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import { CHART_MODE_ABSOLUTE, CHART_MODE_LABEL } from "@/lib/analytics/overview/chart-texts";
import { dayRowsOf, landingRowsOf, trafficSummaryOf } from "@/lib/analytics/overview/derive";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import { getRenderStatus, getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import {
  botDayAlertOf,
  notFoundAlertOf,
  safeShareBps,
  shareTextOf,
  wholePercentOf,
  withoutNotFound,
} from "@/lib/analytics/overview/traffic-rules";
import {
  TRAFFIC_ALERT_BOT_DAY_ACTION,
  TRAFFIC_ALERT_BOT_DAY_DISMISS_KEY,
  TRAFFIC_ALERT_BOT_DAY_TEXT,
  TRAFFIC_ALERT_DISMISS,
  TRAFFIC_ALERT_DISMISS_LABEL,
  TRAFFIC_ALERT_NOT_FOUND_ACTION,
  TRAFFIC_ALERT_NOT_FOUND_DISMISS_KEY,
  TRAFFIC_ALERT_NOT_FOUND_TEXT,
  TRAFFIC_ALERT_REGION,
  TRAFFIC_CHART_TITLE,
  TRAFFIC_DATA_CAPTION,
  TRAFFIC_DATA_TITLE,
  TRAFFIC_EMPTY_DESCRIPTION,
  TRAFFIC_EMPTY_TITLE,
  TRAFFIC_HIDE_NOT_FOUND,
  TRAFFIC_KPI_HINT_ESTIMATE,
  TRAFFIC_KPI_HINT_TOTAL,
  TRAFFIC_KPI_RENDERS,
  TRAFFIC_MODE_BOTS_LABEL,
  TRAFFIC_OFF_DESCRIPTION,
  TRAFFIC_OFF_TITLE,
  TRAFFIC_PAGES_ANCHOR_ID,
  TRAFFIC_PAGES_EMPTY,
  TRAFFIC_PAGES_FILTERED_DESCRIPTION,
  TRAFFIC_PAGES_FILTERED_TITLE,
  TRAFFIC_PAGES_NO_HUMANS_DESCRIPTION,
  TRAFFIC_PAGES_NO_HUMANS_TITLE,
  TRAFFIC_PAGES_TITLE,
  TRAFFIC_SHOW_NOT_FOUND,
  botDayAlertTitle,
  notFoundAlertTitle,
  trafficChartDescriptionOf,
  trafficRowsLabelOf,
} from "@/lib/analytics/overview/traffic-texts";
import type { AnalyticsPeriodDays, TrafficReport } from "@/lib/analytics/overview/traffic-types";
import { RenderKind } from "@/lib/shared/analytics/render-constants";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf, decimalOf, formatDayOf, groupedCellOf } from "./format";
import { fillMissingDays, maskedTotalText, type StackMode } from "./chart-data";
import { KIND_COLOR, OverviewColor } from "./overview-colors";
import { botPeakOf, humanSparkOf } from "./overview-logic";
import {
  ALERT_PRIMARY_CLASS,
  ALERT_SECONDARY_CLASS,
  AlertCard,
  AlertTone,
  CardHeading,
  ColorBars,
  DataAccordionCard,
  KpiCard,
  KpiGrid,
  SegmentedControl,
  Sparkline,
} from "./overview-parts";
import { OverviewTrafficChart } from "./overview-traffic-chart";
import { BOTS_KEY, HUMANS_KEY } from "./overview-traffic-series";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import { useSessionDismiss } from "./session-dismiss";
import { TrafficSkeleton } from "./traffic-skeleton";

const isKind = (value: string): value is RenderKind =>
  Object.values<string>(RenderKind).includes(value);
const kindLabelOf = (key: string) => (isKind(key) ? KIND_LABEL[key] : key);
const kindColorOf = (key: string) => (isKind(key) ? KIND_COLOR[key] : OverviewColor.Human);
const PAGE_LABEL_WIDTH = "190px";

const MODE_OPTIONS = [
  { value: "absolute", label: CHART_MODE_ABSOLUTE },
  { value: "percent", label: TRAFFIC_MODE_BOTS_LABEL },
] as const satisfies readonly { value: StackMode; label: string }[];

type DayTableRow = { day: string; human: number; bots: number; total: number };

const DAY_COLUMNS: readonly ReportColumn<DayTableRow>[] = [
  { header: COL_DAY, cell: (row) => formatDayOf(row.day) },
  { header: COL_HUMAN, end: true, cell: (row) => cellOf(row.human) },
  { header: COL_BOTS, end: true, cell: (row) => cellOf(row.bots) },
  {
    header: COL_TOTAL,
    end: true,
    cell: (row) => maskedTotalText([row.human, row.bots], row.total),
  },
  { header: COL_BOT_SHARE, end: true, cell: (row) => shareTextOf(row.bots, row.total) },
];

function DismissibleAlert({
  storageKey,
  tone,
  title,
  text,
  primary,
}: {
  storageKey: string;
  tone: AlertTone;
  title: string;
  text: string;
  primary: ReactNode;
}) {
  const [dismissed, dismiss] = useSessionDismiss(storageKey);
  if (dismissed) return null;
  return (
    <AlertCard
      tone={tone}
      title={title}
      text={text}
      actions={
        <>
          {primary}
          <button
            type="button"
            className={ALERT_SECONDARY_CLASS}
            aria-label={TRAFFIC_ALERT_DISMISS_LABEL}
            onClick={dismiss}
          >
            {TRAFFIC_ALERT_DISMISS}
          </button>
        </>
      }
    />
  );
}

function TrafficAlerts({ report, days }: { report: TrafficReport; days: AnalyticsPeriodDays }) {
  const notFound = notFoundAlertOf(report.rows);
  const botDay = botDayAlertOf(report.rows);
  if (!notFound && !botDay) return null;
  const notFoundPercent = notFound ? safeShareBps(notFound.notFound, notFound.humans) : null;
  const botPercent = botDay ? safeShareBps(botDay.bots, botDay.total) : null;
  return (
    <section aria-label={TRAFFIC_ALERT_REGION} className="space-y-3">
      {notFound ? (
        <DismissibleAlert
          storageKey={TRAFFIC_ALERT_NOT_FOUND_DISMISS_KEY}
          tone={AlertTone.Critical}
          title={notFoundAlertTitle(
            notFoundPercent === null
              ? null
              : {
                  notFound: decimalOf(notFound.notFound),
                  humans: decimalOf(notFound.humans),
                  percent: wholePercentOf(notFoundPercent),
                },
          )}
          text={TRAFFIC_ALERT_NOT_FOUND_TEXT}
          primary={
            <a href={`#${TRAFFIC_PAGES_ANCHOR_ID}`} className={ALERT_PRIMARY_CLASS}>
              {TRAFFIC_ALERT_NOT_FOUND_ACTION}
            </a>
          }
        />
      ) : null}
      {botDay ? (
        <DismissibleAlert
          storageKey={TRAFFIC_ALERT_BOT_DAY_DISMISS_KEY}
          tone={AlertTone.Warning}
          title={botDayAlertTitle(
            formatDayOf(botDay.day),
            botPercent === null ? null : wholePercentOf(botPercent),
          )}
          text={TRAFFIC_ALERT_BOT_DAY_TEXT}
          primary={
            <Link to="/admin/analytics/crawlers" search={{ days }} className={ALERT_PRIMARY_CLASS}>
              {TRAFFIC_ALERT_BOT_DAY_ACTION}
            </Link>
          }
        />
      ) : null}
    </section>
  );
}

function PagesCard({ report }: { report: TrafficReport }) {
  const [hideNotFound, setHideNotFound] = useState(false);
  const items = useMemo(
    () =>
      withoutNotFound(
        landingRowsOf(report.rows).map((row) => ({
          key: row.key,
          label: kindLabelOf(row.key),
          value: row.human,
          color: kindColorOf(row.key),
        })),
        hideNotFound,
      ),
    [report.rows, hideNotFound],
  );
  const hasHumans = useMemo(
    () => landingRowsOf(report.rows).some((row) => row.human > 0),
    [report.rows],
  );
  const empty = items.every((item) => item.value <= 0);
  return (
    <SectionCard
      padding="lg"
      id={TRAFFIC_PAGES_ANCHOR_ID}
      className="min-w-0 flex-[1_1_520px] scroll-mt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardHeading icon={FileText} title={TRAFFIC_PAGES_TITLE} />
        <button
          type="button"
          aria-pressed={hideNotFound}
          onClick={() => setHideNotFound((value) => !value)}
          className="inline-flex h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-areia-escura focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {hideNotFound ? TRAFFIC_SHOW_NOT_FOUND : TRAFFIC_HIDE_NOT_FOUND}
        </button>
      </div>
      <div className="mt-4">
        {empty ? (
          hasHumans ? (
            <ReportEmpty
              variant="compact"
              cause={ReportEmptyCause.Filtered}
              title={TRAFFIC_PAGES_FILTERED_TITLE}
              description={TRAFFIC_PAGES_FILTERED_DESCRIPTION}
            />
          ) : (
            <ReportEmpty
              variant="compact"
              title={TRAFFIC_PAGES_NO_HUMANS_TITLE}
              description={TRAFFIC_PAGES_NO_HUMANS_DESCRIPTION}
            />
          )
        ) : (
          <ColorBars items={items} emptyText={TRAFFIC_PAGES_EMPTY} labelWidth={PAGE_LABEL_WIDTH} />
        )}
      </div>
    </SectionCard>
  );
}

function ChartCard({ report, totalText }: { report: TrafficReport; totalText: string }) {
  const [mode, setMode] = useState<StackMode>("absolute");
  const cells = useMemo(
    () =>
      fillMissingDays(
        dayRowsOf(report.rows).map((row) => ({
          day: row.day,
          values: { [HUMANS_KEY]: row.human, [BOTS_KEY]: row.bots },
        })),
      ),
    [report.rows],
  );
  const peak = useMemo(() => botPeakOf(report.rows), [report.rows]);
  return (
    <SectionCard padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardHeading
          icon={BarChart3}
          title={TRAFFIC_CHART_TITLE}
          description={trafficChartDescriptionOf(totalText)}
        />
        <SegmentedControl
          label={CHART_MODE_LABEL}
          options={MODE_OPTIONS}
          value={mode}
          onChange={setMode}
        />
      </div>
      <div className="mt-4">
        <OverviewTrafficChart cells={cells} peak={peak} mode={mode} />
      </div>
    </SectionCard>
  );
}

function DaysCard({ report }: { report: TrafficReport }) {
  const days = useMemo(() => dayRowsOf(report.rows), [report.rows]);
  return (
    <DataAccordionCard
      icon={CalendarDays}
      title={TRAFFIC_DATA_TITLE}
      countLabel={trafficRowsLabelOf(days.length)}
      className="min-w-0 flex-[1_1_280px]"
    >
      <ReportTable
        caption={TRAFFIC_DATA_CAPTION}
        columns={DAY_COLUMNS}
        rows={days}
        rowKey={(row) => row.day}
      />
    </DataAccordionCard>
  );
}

function TrafficContent({
  report,
  trackingOff,
  days,
}: {
  report: TrafficReport;
  trackingOff: boolean;
  days: AnalyticsPeriodDays;
}) {
  const summary = trafficSummaryOf(report.rows);
  const label = rulesLabelOf(report.rule_versions);
  const spark = useMemo(() => humanSparkOf(report.rows), [report.rows]);
  if (summary.total === 0) {
    return trackingOff ? (
      <ReportEmpty
        cause={ReportEmptyCause.TrackingOff}
        title={TRAFFIC_OFF_TITLE}
        description={TRAFFIC_OFF_DESCRIPTION}
      />
    ) : (
      <ReportEmpty title={TRAFFIC_EMPTY_TITLE} description={TRAFFIC_EMPTY_DESCRIPTION} />
    );
  }
  const totalText = maskedTotalText([summary.human, summary.bots], summary.total);
  const shareText = shareTextOf(summary.bots, summary.total);
  return (
    <div className="space-y-6">
      <TrafficAlerts report={report} days={days} />
      <KpiGrid>
        <KpiCard label={TRAFFIC_KPI_RENDERS} value={totalText} hint={TRAFFIC_KPI_HINT_TOTAL} />
        <KpiCard
          label={COL_HUMAN}
          value={groupedCellOf(summary.human)}
          hint={TRAFFIC_KPI_HINT_ESTIMATE}
          accessory={
            spark ? (
              <Sparkline
                values={spark.values}
                label={`${COL_HUMAN}, ${spark.first} – ${spark.last}`}
              />
            ) : null
          }
        />
        <KpiCard
          label={COL_BOTS}
          value={groupedCellOf(summary.bots)}
          hint={TRAFFIC_KPI_HINT_ESTIMATE}
        />
        <KpiCard label={BOT_SHARE_LABEL} value={shareText} hint={label} />
      </KpiGrid>
      {report.rule_versions.length > 1 ? (
        <p className="text-xs text-muted-foreground">{RULES_MIXED}</p>
      ) : null}
      <ChartCard report={report} totalText={totalText} />
      <div className="flex flex-wrap items-start gap-4">
        <PagesCard report={report} />
        <DaysCard report={report} />
      </div>
    </div>
  );
}

export function TrafficTab({ days }: { days: AnalyticsPeriodDays }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopTraffic, days],
    queryFn: () => getTrafficReport({ data: { days } }),
  });
  const status = useQuery({
    queryKey: [QueryKey.ShopRenderStatus],
    queryFn: () => getRenderStatus(),
  });
  const trackingOff = status.data?.ok === true && !status.data.status.enabled;
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      failed={query.isError}
      fetching={query.isFetching}
      onRetry={() => void query.refetch()}
      skeleton={<TrafficSkeleton />}
    >
      {(report) => <TrafficContent report={report} trackingOff={trackingOff} days={days} />}
    </ReportBody>
  );
}
