import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Globe, Megaphone } from "lucide-react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  COL_HOST,
  COL_HUMAN,
  COL_SHARE,
  COL_SOURCE,
  COL_UTM,
  RULES_MIXED,
  SOURCES_CLASS_TITLE,
  SOURCES_HOST_TITLE,
  SOURCES_LIMIT_NOTE,
  SOURCES_UTM_TITLE,
  SOURCE_LABEL,
  UTM_JOINER,
  UTM_NONE,
} from "@/lib/analytics/overview/analytics-texts";
import {
  sourceClassRowsOf,
  sourceHostRowsOf,
  sourceUtmRowsOf,
  type SourceClassRow,
  type SourceDetailRow,
} from "@/lib/analytics/overview/derive";
import {
  SOURCES_CLASS_BARS_EMPTY,
  SOURCES_CLASS_DATA_TITLE,
  SOURCES_DIRECT_BODY,
  SOURCES_DIRECT_LINK,
  SOURCES_DIRECT_TITLE,
  SOURCES_EMPTY_BODY,
  SOURCES_EMPTY_LINK,
  SOURCES_EMPTY_TITLE,
  SOURCES_HOST_EMPTY_BODY,
  SOURCES_HOST_EMPTY_TITLE,
  SOURCES_SCOPE_NOTE,
  SOURCES_SHARE_HIDDEN_NOTE,
  SOURCES_UTM_EMPTY_BODY,
  SOURCES_UTM_EMPTY_TITLE,
  sourcesDirectTotalText,
} from "@/lib/analytics/overview/sources-texts";
import { getSourcesReport } from "@/lib/analytics/overview/traffic.functions";
import type { AnalyticsPeriodDays, SourcesReport } from "@/lib/analytics/overview/traffic-types";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf } from "@/components/analytics/overview/format";
import { CollapsibleData } from "./collapsible-data";
import { RatioBars } from "./ratio-bars";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import { classBarItemsOf, classShareHiddenOf, directBannerOf, shareTextOf } from "./sources-logic";
import { SourcesSkeleton } from "./sources-skeleton";
import { useTrackingOff } from "./use-tracking-off";

function DirectBanner({ rows, days }: { rows: SourceClassRow[]; days: AnalyticsPeriodDays }) {
  const banner = directBannerOf(rows);
  if (!banner) return null;
  return (
    <AlertBanner
      variant="warning"
      title={SOURCES_DIRECT_TITLE}
      role="note"
      action={
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/analytics/traffic" search={{ days }}>
            {SOURCES_DIRECT_LINK}
          </Link>
        </Button>
      }
    >
      {SOURCES_DIRECT_BODY}
      {banner.totalText ? ` ${sourcesDirectTotalText(banner.totalText)}` : ""}
    </AlertBanner>
  );
}

function ClassCard({ rows }: { rows: SourceClassRow[] }) {
  const columns: readonly ReportColumn<SourceClassRow>[] = [
    { header: COL_SOURCE, cell: (row) => SOURCE_LABEL[row.source] },
    { header: COL_HUMAN, end: true, cell: (row) => cellOf(row.total) },
    { header: COL_SHARE, end: true, cell: (row) => shareTextOf(row, rows) },
  ];
  return (
    <SectionCard title={SOURCES_CLASS_TITLE}>
      <p className="text-sm text-muted-foreground">{SOURCES_SCOPE_NOTE}</p>
      <RatioBars
        items={classBarItemsOf(rows, (row) => SOURCE_LABEL[row.source])}
        emptyText={SOURCES_CLASS_BARS_EMPTY}
      />
      <CollapsibleData title={SOURCES_CLASS_DATA_TITLE} rows={rows.length}>
        <ReportTable
          caption={SOURCES_CLASS_TITLE}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.source}
        />
      </CollapsibleData>
      {classShareHiddenOf(rows) ? (
        <p className="text-xs text-muted-foreground">{SOURCES_SHARE_HIDDEN_NOTE}</p>
      ) : null}
      <p className="text-xs text-muted-foreground">{SOURCES_LIMIT_NOTE}</p>
    </SectionCard>
  );
}

function DetailTable({
  title,
  firstColumn,
  rows,
  empty,
}: {
  title: string;
  firstColumn: string;
  rows: SourceDetailRow[];
  empty: ReactNode;
}) {
  const columns: readonly ReportColumn<SourceDetailRow>[] = [
    { header: firstColumn, cell: (row) => row.label },
    { header: COL_SOURCE, cell: (row) => SOURCE_LABEL[row.source] },
    { header: COL_HUMAN, end: true, cell: (row) => cellOf(row.total) },
  ];
  return (
    <SectionCard title={title} className="min-w-0">
      {rows.length === 0 ? (
        empty
      ) : (
        <ReportTable
          caption={title}
          columns={columns}
          rows={rows}
          rowKey={(row) => `${row.source}|${row.label}`}
        />
      )}
    </SectionCard>
  );
}

function SourcesEmpty({ days }: { days: AnalyticsPeriodDays }) {
  const trackingOff = useTrackingOff();
  if (trackingOff) return <ReportEmpty cause={ReportEmptyCause.TrackingOff} />;
  return (
    <ReportEmpty
      title={SOURCES_EMPTY_TITLE}
      description={SOURCES_EMPTY_BODY}
      action={
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/analytics/traffic" search={{ days }}>
            {SOURCES_EMPTY_LINK}
          </Link>
        </Button>
      }
    />
  );
}

function SourcesContent({ report, days }: { report: SourcesReport; days: AnalyticsPeriodDays }) {
  const classes = sourceClassRowsOf(report.rows);
  if (classes.length === 0) return <SourcesEmpty days={days} />;
  return (
    <div className="space-y-4">
      <DirectBanner rows={classes} days={days} />
      <ClassCard rows={classes} />
      {report.rule_versions.length > 1 ? (
        <p className="text-xs text-muted-foreground">{RULES_MIXED}</p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <DetailTable
          title={SOURCES_HOST_TITLE}
          firstColumn={COL_HOST}
          rows={sourceHostRowsOf(report.rows)}
          empty={
            <ReportEmpty
              variant="compact"
              icon={Globe}
              title={SOURCES_HOST_EMPTY_TITLE}
              description={SOURCES_HOST_EMPTY_BODY}
            />
          }
        />
        <DetailTable
          title={SOURCES_UTM_TITLE}
          firstColumn={COL_UTM}
          rows={sourceUtmRowsOf(report.rows, UTM_JOINER, UTM_NONE)}
          empty={
            <ReportEmpty
              variant="compact"
              icon={Megaphone}
              title={SOURCES_UTM_EMPTY_TITLE}
              description={SOURCES_UTM_EMPTY_BODY}
            />
          }
        />
      </div>
    </div>
  );
}

export function SourcesTab({ days }: { days: AnalyticsPeriodDays }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopSources, days],
    queryFn: () => getSourcesReport({ data: { days } }),
  });
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      failed={query.isError}
      fetching={query.isFetching}
      onRetry={() => void query.refetch()}
      skeleton={<SourcesSkeleton />}
    >
      {(report) => <SourcesContent report={report} days={days} />}
    </ReportBody>
  );
}
