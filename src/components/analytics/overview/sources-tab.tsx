import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Globe, Link2, Table2, Tag, TriangleAlert, type LucideIcon } from "lucide-react";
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
  trafficSummaryOf,
  type SourceClassRow,
  type SourceDetailRow,
} from "@/lib/analytics/overview/derive";
import {
  SOURCES_CLASS_BARS_EMPTY,
  SOURCES_CLASS_DATA_TITLE,
  SOURCES_DIRECT_BODY,
  SOURCES_DIRECT_LINK_LABEL,
  SOURCES_UTM_SKELETON_WIDTHS,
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
import { trafficRowsLabelOf } from "@/lib/analytics/overview/traffic-texts";
import { getSourcesReport, getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import type { AnalyticsPeriodDays, SourcesReport } from "@/lib/analytics/overview/traffic-types";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import type { RenderSource } from "@/lib/shared/analytics/render-constants";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf } from "@/components/analytics/overview/format";
import { SOURCE_COLOR } from "./overview-colors";
import { ColorBars, CardHeading, DataAccordionCard } from "./overview-parts";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import {
  classBarItemsOf,
  classShareHiddenOf,
  classValueTextOf,
  directBannerOf,
  shareTextOf,
} from "./sources-logic";
import { SourcesSkeleton } from "./sources-skeleton";
import { useTrackingOff } from "./use-tracking-off";

function DirectBanner({
  rows,
  days,
  trafficHumans,
}: {
  rows: SourceClassRow[];
  days: AnalyticsPeriodDays;
  trafficHumans: string | null;
}) {
  const banner = directBannerOf(rows);
  if (!banner) return null;
  return (
    <div
      role="note"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amarelo/50 bg-amarelo/20 px-4 py-2.5"
    >
      <TriangleAlert className="size-5 shrink-0 text-argila" aria-hidden="true" />
      <p className="min-w-0 flex-[1_1_320px] text-sm text-foreground">
        <strong className="font-semibold">{SOURCES_DIRECT_TITLE}</strong> {SOURCES_DIRECT_BODY}
        {banner.totalText ? ` ${sourcesDirectTotalText(banner.totalText, trafficHumans)}` : ""}
      </p>
      <Link
        to="/admin/analytics/traffic"
        search={{ days }}
        className="inline-flex min-h-11 items-center text-sm font-medium text-primary no-underline hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {SOURCES_DIRECT_LINK_LABEL}
      </Link>
    </div>
  );
}

function ClassCard({ rows }: { rows: SourceClassRow[] }) {
  const columns: readonly ReportColumn<SourceClassRow>[] = [
    { header: COL_SOURCE, cell: (row) => SOURCE_LABEL[row.source] },
    { header: COL_HUMAN, end: true, cell: (row) => cellOf(row.total) },
    { header: COL_SHARE, end: true, cell: (row) => shareTextOf(row, rows) },
  ];
  const items = classBarItemsOf(rows, (row) => SOURCE_LABEL[row.source]).map((item) => ({
    ...item,
    color: SOURCE_COLOR[item.key as RenderSource],
  }));
  const textByKey = new Map(rows.map((row) => [row.source, classValueTextOf(row, rows)]));
  return (
    <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-4">
      <SectionCard padding="lg">
        <CardHeading icon={Link2} title={SOURCES_CLASS_TITLE} />
        <div className="mt-4">
          <ColorBars
            items={items}
            emptyText={SOURCES_CLASS_BARS_EMPTY}
            labelWidth="120px"
            valueWidth="7rem"
            textByKey={textByKey}
            hideMaskedFill
          />
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          {SOURCES_SCOPE_NOTE}
          {classShareHiddenOf(rows) ? ` ${SOURCES_SHARE_HIDDEN_NOTE}` : ""}
        </p>
        <p className="mt-2 text-xs text-muted-foreground">{SOURCES_LIMIT_NOTE}</p>
      </SectionCard>
      <DataAccordionCard
        icon={Table2}
        title={SOURCES_CLASS_DATA_TITLE}
        countLabel={trafficRowsLabelOf(rows.length)}
      >
        <ReportTable
          caption={SOURCES_CLASS_TITLE}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.source}
        />
      </DataAccordionCard>
    </div>
  );
}

function DetailTable({
  title,
  icon,
  firstColumn,
  rows,
  empty,
}: {
  title: string;
  icon: LucideIcon;
  firstColumn: string;
  rows: SourceDetailRow[];
  empty: ReactNode;
}) {
  return (
    <SectionCard padding="lg" className="min-w-0">
      <CardHeading icon={icon} title={title} />
      <div className="mt-4">
        {rows.length === 0 ? (
          empty
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-max text-sm">
              <caption className="sr-only">{title}</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {firstColumn}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {COL_SOURCE}
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    {COL_HUMAN}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.source}|${row.label}`} className="h-11 border-b border-border">
                    <th scope="row" className="py-1 pr-3 text-left font-normal text-foreground">
                      {row.label}
                    </th>
                    <td className="py-1 pr-3 text-foreground">{SOURCE_LABEL[row.source]}</td>
                    <td className="py-1 text-right">
                      <span className="inline-block min-w-[34px] rounded-full bg-areia-escura px-2 py-0.5 text-center text-xs tabular-nums text-muted-foreground">
                        {cellOf(row.total)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </SectionCard>
  );
}

function UtmEmpty() {
  return (
    <div className="flex flex-col items-center rounded-[14px] border border-dashed border-border bg-areia-clara px-5 py-6 text-center">
      <div aria-hidden="true" className="mb-4 w-full space-y-2 opacity-70">
        {SOURCES_UTM_SKELETON_WIDTHS.map((width) => (
          <div key={width} className="flex items-center gap-2" style={{ width }}>
            <span className="size-5 shrink-0 rounded bg-areia-escura" />
            <span className="h-3 flex-1 rounded-full bg-areia-escura" />
          </div>
        ))}
      </div>
      <span
        aria-hidden="true"
        className="mb-3 inline-flex size-[52px] items-center justify-center rounded-full border border-border bg-card text-primary"
      >
        <Tag className="size-6" />
      </span>
      <p className="font-display text-lg font-medium text-foreground">{SOURCES_UTM_EMPTY_TITLE}</p>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">{SOURCES_UTM_EMPTY_BODY}</p>
    </div>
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
  const traffic = useQuery({
    queryKey: [QueryKey.ShopTraffic, days],
    queryFn: () => getTrafficReport({ data: { days } }),
  });
  const classes = sourceClassRowsOf(report.rows);
  if (classes.length === 0) return <SourcesEmpty days={days} />;
  const trafficHumans =
    traffic.data?.ok === true ? cellOf(trafficSummaryOf(traffic.data.report.rows).human) : null;
  return (
    <div className="space-y-4">
      <DirectBanner rows={classes} days={days} trafficHumans={trafficHumans} />
      {report.rule_versions.length > 1 ? (
        <p className="text-xs text-muted-foreground">{RULES_MIXED}</p>
      ) : null}
      <div className="flex flex-wrap items-start gap-4">
        <ClassCard rows={classes} />
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
          <DetailTable
            title={SOURCES_HOST_TITLE}
            icon={Link2}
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
            icon={Tag}
            firstColumn={COL_UTM}
            rows={sourceUtmRowsOf(report.rows, UTM_JOINER, UTM_NONE)}
            empty={<UtmEmpty />}
          />
        </div>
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
