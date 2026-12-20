import { useQuery } from "@tanstack/react-query";
import { Activity, Bot, Inbox, Percent, User } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { KpiItem, KpiRow } from "@/components/shared/admin/kpi-row";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
  BOT_SHARE_LABEL,
  COL_BOTS,
  COL_BOT_SHARE,
  COL_DAY,
  COL_HUMAN,
  COL_PAGE,
  COL_TOTAL,
  EMPTY,
  KIND_LABEL,
  RULES_MIXED,
  TOTAL_RENDERS_LABEL,
  TRAFFIC_DAYS_TITLE,
  TRAFFIC_LANDING_TITLE,
  TRAFFIC_NOTE,
  TRAFFIC_SPLIT_TITLE,
  rulesLabelOf,
} from "@/lib/analytics/overview/analytics-texts";
import {
  dayRowsOf,
  landingRowsOf,
  ratioBps,
  trafficSummaryOf,
} from "@/lib/analytics/overview/derive";
import { getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import type { TrafficReport } from "@/lib/analytics/overview/traffic-types";
import { RenderKind } from "@/lib/shared/analytics/render-constants";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf, formatDayOf, percentOfBps } from "@/components/analytics/overview/format";
import { InlineEmpty } from "./inline-empty";
import { ReportBody } from "./report-body";
import { ReportTable, type ReportColumn } from "./report-table";
import { TrafficSkeleton } from "./report-skeletons";

const isKind = (value: string): value is RenderKind =>
  Object.values<string>(RenderKind).includes(value);
const DAYS_MAX_HEIGHT = "max-h-96";
const kindLabelOf = (key: string) => (isKind(key) ? KIND_LABEL[key] : key);

type GroupRow = { key: string; label: string; human: number; bots: number; total: number };

function Group({
  title,
  caption,
  firstColumn,
  rows,
  maxHeight,
}: {
  title: string;
  caption: string;
  firstColumn: string;
  rows: GroupRow[];
  maxHeight?: string;
}) {
  const columns: readonly ReportColumn<GroupRow>[] = [
    { header: firstColumn, cell: (row) => row.label },
    { header: COL_HUMAN, end: true, cell: (row) => cellOf(row.human) },
    { header: COL_BOTS, end: true, cell: (row) => cellOf(row.bots) },
    { header: COL_TOTAL, end: true, cell: (row) => cellOf(row.total) },
    {
      header: COL_BOT_SHARE,
      end: true,
      cell: (row) => percentOfBps(ratioBps(row.bots, row.total)),
    },
  ];
  return (
    <SectionCard title={title}>
      {rows.length === 0 ? (
        <InlineEmpty text={EMPTY} />
      ) : (
        <ReportTable
          caption={caption}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.key}
          maxHeight={maxHeight}
        />
      )}
    </SectionCard>
  );
}

function TrafficContent({ report }: { report: TrafficReport }) {
  const summary = trafficSummaryOf(report.rows);
  const label = rulesLabelOf(report.rule_versions);
  if (summary.total === 0) return <EmptyState icon={Inbox} title={EMPTY} />;
  return (
    <div className="space-y-4">
      <SectionCard title={TRAFFIC_SPLIT_TITLE}>
        <KpiRow>
          <KpiItem icon={Activity} label={TOTAL_RENDERS_LABEL} value={cellOf(summary.total)} />
          <KpiItem icon={User} label={COL_HUMAN} value={cellOf(summary.human)} />
          <KpiItem icon={Bot} label={COL_BOTS} value={cellOf(summary.bots)} />
          <KpiItem
            icon={Percent}
            label={BOT_SHARE_LABEL}
            value={percentOfBps(summary.botShareBps)}
            hint={label}
          />
        </KpiRow>
        {report.rule_versions.length > 1 ? (
          <p className="mt-3 text-xs text-muted-foreground">{RULES_MIXED}</p>
        ) : null}
      </SectionCard>
      <Group
        title={TRAFFIC_DAYS_TITLE}
        caption={TRAFFIC_DAYS_TITLE}
        firstColumn={COL_DAY}
        rows={dayRowsOf(report.rows).map((row) => ({
          ...row,
          key: row.day,
          label: formatDayOf(row.day),
        }))}
        maxHeight={DAYS_MAX_HEIGHT}
      />
      <Group
        title={TRAFFIC_LANDING_TITLE}
        caption={TRAFFIC_LANDING_TITLE}
        firstColumn={COL_PAGE}
        rows={landingRowsOf(report.rows).map((row) => ({ ...row, label: kindLabelOf(row.key) }))}
      />
    </div>
  );
}

export function TrafficTab({ days }: { days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopTraffic, days],
    queryFn: () => getTrafficReport({ data: { days } }),
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{TRAFFIC_NOTE}</p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
        skeleton={<TrafficSkeleton />}
      >
        {(report) => <TrafficContent report={report} />}
      </ReportBody>
    </div>
  );
}
