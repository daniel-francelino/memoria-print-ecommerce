import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui/table";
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
  SOURCES_TITLE,
  SOURCES_UTM_TITLE,
  SOURCE_LABEL,
  UTM_JOINER,
  UTM_NONE,
} from "@/lib/analytics/overview/analytics-texts";
import {
  sourceClassRowsOf,
  sourceHostRowsOf,
  sourceUtmRowsOf,
  type SourceDetailRow,
} from "@/lib/analytics/overview/derive";
import { getSourcesReport } from "@/lib/analytics/overview/traffic.functions";
import type { SourcesReport } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf, percentOfBps } from "@/components/analytics/overview/format";
import { ReportBody } from "./report-body";

function DetailTable({
  title,
  firstColumn,
  rows,
}: {
  title: string;
  firstColumn: string;
  rows: SourceDetailRow[];
}) {
  return (
    <SectionCard title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{EMPTY}</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">{title}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{firstColumn}</TableHead>
              <TableHead scope="col">{COL_SOURCE}</TableHead>
              <TableHead scope="col" className="text-right">
                {COL_HUMAN}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.source}|${row.label}`}>
                <TableHead scope="row" className="font-normal text-foreground">
                  {row.label}
                </TableHead>
                <TableCell>{SOURCE_LABEL[row.source]}</TableCell>
                <TableCell className="text-right">{cellOf(row.total)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}

function SourcesContent({ report }: { report: SourcesReport }) {
  const classes = sourceClassRowsOf(report.rows);
  if (classes.length === 0) return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <div className="space-y-4">
      <SectionCard title={SOURCES_CLASS_TITLE}>
        <Table>
          <TableCaption className="sr-only">{SOURCES_CLASS_TITLE}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{COL_SOURCE}</TableHead>
              <TableHead scope="col" className="text-right">
                {COL_HUMAN}
              </TableHead>
              <TableHead scope="col" className="text-right">
                {COL_SHARE}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {classes.map((row) => (
              <TableRow key={row.source}>
                <TableHead scope="row" className="font-normal text-foreground">
                  {SOURCE_LABEL[row.source]}
                </TableHead>
                <TableCell className="text-right">{cellOf(row.total)}</TableCell>
                <TableCell className="text-right">{percentOfBps(row.shareBps)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {report.rule_versions.length > 1 ? (
          <p className="mt-3 text-xs text-muted-foreground">{RULES_MIXED}</p>
        ) : null}
      </SectionCard>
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
  );
}

export function SourcesTab({ days }: { days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopSources, days],
    queryFn: () => getSourcesReport({ data: { days } }),
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        <strong>{SOURCES_TITLE}.</strong> {SOURCES_NOTE}
      </p>
      <p className="text-xs text-muted-foreground">{SOURCES_LIMIT_NOTE}</p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
      >
        {(report) => <SourcesContent report={report} />}
      </ReportBody>
    </div>
  );
}
