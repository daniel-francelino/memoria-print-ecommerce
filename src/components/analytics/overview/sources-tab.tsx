import { useQuery } from "@tanstack/react-query";
import { Inbox } from "lucide-react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { EmptyState } from "@/components/shared/admin/empty-state";
import {
  COL_HOST,
  COL_HUMAN,
  COL_SHARE,
  COL_SOURCE,
  COL_UTM,
  EMPTY,
  RULES_MIXED,
  SOURCES_CLASS_TITLE,
  SOURCES_HOST_TITLE,
  SOURCES_LIMIT_NOTE,
  SOURCES_NOTE,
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
import { getSourcesReport } from "@/lib/analytics/overview/traffic.functions";
import type { SourcesReport } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf, percentOfBps } from "@/components/analytics/overview/format";
import { InlineEmpty } from "./inline-empty";
import { ReportBody } from "./report-body";
import { ReportTable, type ReportColumn } from "./report-table";
import { SourcesSkeleton } from "./report-skeletons";

const CLASS_COLUMNS: readonly ReportColumn<SourceClassRow>[] = [
  { header: COL_SOURCE, cell: (row) => SOURCE_LABEL[row.source] },
  { header: COL_HUMAN, end: true, cell: (row) => cellOf(row.total) },
  { header: COL_SHARE, end: true, cell: (row) => percentOfBps(row.shareBps) },
];

function DetailTable({
  title,
  firstColumn,
  rows,
}: {
  title: string;
  firstColumn: string;
  rows: SourceDetailRow[];
}) {
  const columns: readonly ReportColumn<SourceDetailRow>[] = [
    { header: firstColumn, cell: (row) => row.label },
    { header: COL_SOURCE, cell: (row) => SOURCE_LABEL[row.source] },
    { header: COL_HUMAN, end: true, cell: (row) => cellOf(row.total) },
  ];
  return (
    <SectionCard title={title} className="min-w-0">
      {rows.length === 0 ? (
        <InlineEmpty text={EMPTY} />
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

function SourcesContent({ report }: { report: SourcesReport }) {
  const classes = sourceClassRowsOf(report.rows);
  if (classes.length === 0) return <EmptyState icon={Inbox} title={EMPTY} />;
  return (
    <div className="space-y-4">
      <SectionCard title={SOURCES_CLASS_TITLE}>
        <ReportTable
          caption={SOURCES_CLASS_TITLE}
          columns={CLASS_COLUMNS}
          rows={classes}
          rowKey={(row) => row.source}
        />
        <p className="text-xs text-muted-foreground">{SOURCES_LIMIT_NOTE}</p>
        {report.rule_versions.length > 1 ? (
          <p className="mt-3 text-xs text-muted-foreground">{RULES_MIXED}</p>
        ) : null}
      </SectionCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <DetailTable
          title={SOURCES_HOST_TITLE}
          firstColumn={COL_HOST}
          rows={sourceHostRowsOf(report.rows)}
        />
        <DetailTable
          title={SOURCES_UTM_TITLE}
          firstColumn={COL_UTM}
          rows={sourceUtmRowsOf(report.rows, UTM_JOINER, UTM_NONE)}
        />
      </div>
    </div>
  );
}

export function SourcesTab({ days }: { days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopSources, days],
    queryFn: () => getSourcesReport({ data: { days } }),
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{SOURCES_NOTE}</p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
        skeleton={<SourcesSkeleton />}
      >
        {(report) => <SourcesContent report={report} />}
      </ReportBody>
    </div>
  );
}
