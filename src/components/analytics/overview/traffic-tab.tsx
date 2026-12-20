import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Activity, Bot, Percent, User } from "lucide-react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { KpiItem, KpiRow } from "@/components/shared/admin/kpi-row";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import {
  BOT_SHARE_LABEL,
  COL_BOTS,
  COL_BOT_SHARE,
  COL_DAY,
  COL_HUMAN,
  COL_TOTAL,
  KIND_LABEL,
  RULES_MIXED,
  TOTAL_RENDERS_LABEL,
  TRAFFIC_NOTE,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import { dayRowsOf, landingRowsOf, trafficSummaryOf } from "@/lib/analytics/overview/derive";
import {
  botDayAlertOf,
  notFoundAlertOf,
  safeShareBps,
  shareTextOf,
  wholePercentOf,
  withoutNotFound,
} from "@/lib/analytics/overview/traffic-rules";
import {
  TRAFFIC_ALERT_BOT_DAY_DISMISS_KEY,
  TRAFFIC_ALERT_BOT_DAY_TEXT,
  TRAFFIC_ALERT_DISMISS,
  TRAFFIC_ALERT_DISMISS_LABEL,
  TRAFFIC_ALERT_NOT_FOUND_DISMISS_KEY,
  TRAFFIC_ALERT_NOT_FOUND_TEXT,
  TRAFFIC_CHART_TITLE,
  TRAFFIC_DATA_CAPTION,
  TRAFFIC_DATA_TITLE,
  TRAFFIC_HIDE_NOT_FOUND,
  TRAFFIC_KPI_HINT_ESTIMATE,
  TRAFFIC_KPI_HINT_TOTAL,
  TRAFFIC_EMPTY_DESCRIPTION,
  TRAFFIC_EMPTY_TITLE,
  TRAFFIC_OFF_DESCRIPTION,
  TRAFFIC_OFF_TITLE,
  TRAFFIC_PAGES_EMPTY,
  TRAFFIC_PAGES_FILTERED_DESCRIPTION,
  TRAFFIC_PAGES_FILTERED_TITLE,
  TRAFFIC_PAGES_NO_HUMANS_DESCRIPTION,
  TRAFFIC_PAGES_NO_HUMANS_TITLE,
  TRAFFIC_PAGES_TITLE,
  TRAFFIC_SERIES_BOTS,
  TRAFFIC_SERIES_HUMANS,
  botDayAlertTitle,
  notFoundAlertTitle,
} from "@/lib/analytics/overview/traffic-texts";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import { getRenderStatus, getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import type { TrafficReport } from "@/lib/analytics/overview/traffic-types";
import { RenderKind } from "@/lib/shared/analytics/render-constants";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf, decimalOf, formatDayOf } from "@/components/analytics/overview/format";
import { fillMissingDays, maskedTotalText, type StackMode, type StackSeries } from "./chart-data";
import { CollapsibleData } from "./collapsible-data";
import { DayBarsChart } from "./day-bars-chart";
import { RatioBars } from "./ratio-bars";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import { useSessionDismiss } from "./session-dismiss";
import { TrafficSkeleton } from "./traffic-skeleton";

const HUMANS_KEY = "human";
const BOTS_KEY = "bots";
const NOT_FOUND_SWITCH_ID = "traffic-hide-not-found";
const SERIES: readonly StackSeries[] = [
  { key: HUMANS_KEY, label: TRAFFIC_SERIES_HUMANS },
  { key: BOTS_KEY, label: TRAFFIC_SERIES_BOTS },
];

const isKind = (value: string): value is RenderKind =>
  Object.values<string>(RenderKind).includes(value);
const kindLabelOf = (key: string) => (isKind(key) ? KIND_LABEL[key] : key);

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
  title,
  text,
}: {
  storageKey: string;
  title: string;
  text: string;
}) {
  const [dismissed, dismiss] = useSessionDismiss(storageKey);
  if (dismissed) return null;
  return (
    <AlertBanner
      variant="warning"
      role="note"
      title={title}
      action={
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          aria-label={TRAFFIC_ALERT_DISMISS_LABEL}
          onClick={dismiss}
        >
          {TRAFFIC_ALERT_DISMISS}
        </Button>
      }
    >
      {text}
    </AlertBanner>
  );
}

function TrafficAlerts({ report }: { report: TrafficReport }) {
  const notFound = notFoundAlertOf(report.rows);
  const botDay = botDayAlertOf(report.rows);
  if (!notFound && !botDay) return null;
  const notFoundPercent = notFound ? safeShareBps(notFound.notFound, notFound.humans) : null;
  const botPercent = botDay ? safeShareBps(botDay.bots, botDay.total) : null;
  return (
    <div className="space-y-2">
      {notFound ? (
        <DismissibleAlert
          storageKey={TRAFFIC_ALERT_NOT_FOUND_DISMISS_KEY}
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
        />
      ) : null}
      {botDay ? (
        <DismissibleAlert
          storageKey={TRAFFIC_ALERT_BOT_DAY_DISMISS_KEY}
          title={botDayAlertTitle(
            formatDayOf(botDay.day),
            botPercent === null ? null : wholePercentOf(botPercent),
          )}
          text={TRAFFIC_ALERT_BOT_DAY_TEXT}
        />
      ) : null}
    </div>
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
      title={TRAFFIC_PAGES_TITLE}
      actions={
        <div className="flex min-h-11 items-center gap-2">
          <Switch
            id={NOT_FOUND_SWITCH_ID}
            checked={hideNotFound}
            onCheckedChange={setHideNotFound}
          />
          <Label htmlFor={NOT_FOUND_SWITCH_ID}>{TRAFFIC_HIDE_NOT_FOUND}</Label>
        </div>
      }
    >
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
        <RatioBars items={items} emptyText={TRAFFIC_PAGES_EMPTY} />
      )}
    </SectionCard>
  );
}

function DaysCard({ report }: { report: TrafficReport }) {
  const [mode, setMode] = useState<StackMode>("absolute");
  const days = useMemo(() => dayRowsOf(report.rows), [report.rows]);
  const cells = useMemo(
    () =>
      fillMissingDays(
        days.map((row) => ({
          day: row.day,
          values: { [HUMANS_KEY]: row.human, [BOTS_KEY]: row.bots },
        })),
      ),
    [days],
  );
  return (
    <SectionCard title={TRAFFIC_CHART_TITLE}>
      <div className="space-y-3">
        <DayBarsChart cells={cells} series={SERIES} mode={mode} onModeChange={setMode} />
        <CollapsibleData title={TRAFFIC_DATA_TITLE} rows={days.length}>
          <ReportTable
            caption={TRAFFIC_DATA_CAPTION}
            columns={DAY_COLUMNS}
            rows={days}
            rowKey={(row) => row.day}
          />
        </CollapsibleData>
      </div>
    </SectionCard>
  );
}

function TrafficContent({ report, trackingOff }: { report: TrafficReport; trackingOff: boolean }) {
  const summary = trafficSummaryOf(report.rows);
  const label = rulesLabelOf(report.rule_versions);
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
  return (
    <div className="space-y-4">
      <TrafficAlerts report={report} />
      <KpiRow>
        <KpiItem
          icon={Activity}
          label={TOTAL_RENDERS_LABEL}
          value={maskedTotalText([summary.human, summary.bots], summary.total)}
          hint={TRAFFIC_KPI_HINT_TOTAL}
        />
        <KpiItem
          icon={User}
          label={COL_HUMAN}
          value={cellOf(summary.human)}
          hint={TRAFFIC_KPI_HINT_ESTIMATE}
        />
        <KpiItem
          icon={Bot}
          label={COL_BOTS}
          value={cellOf(summary.bots)}
          hint={TRAFFIC_KPI_HINT_ESTIMATE}
        />
        <KpiItem
          icon={Percent}
          label={BOT_SHARE_LABEL}
          value={shareTextOf(summary.bots, summary.total)}
          hint={label}
        />
      </KpiRow>
      {report.rule_versions.length > 1 ? (
        <p className="text-xs text-muted-foreground">{RULES_MIXED}</p>
      ) : null}
      <DaysCard report={report} />
      <PagesCard report={report} />
    </div>
  );
}

export function TrafficTab({ days }: { days: number }) {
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
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{TRAFFIC_NOTE}</p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        fetching={query.isFetching}
        onRetry={() => void query.refetch()}
        skeleton={<TrafficSkeleton />}
      >
        {(report) => <TrafficContent report={report} trackingOff={trackingOff} />}
      </ReportBody>
    </div>
  );
}
