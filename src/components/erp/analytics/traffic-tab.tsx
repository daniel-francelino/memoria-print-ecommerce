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
  BOT_SHARE_LABEL,
  COL_BOTS,
  COL_BOT_SHARE,
  COL_COUNTRY,
  COL_DAY,
  COL_HUMAN,
  COL_PAGE,
  COL_TOTAL,
  EMPTY,
  KIND_LABEL,
  RULES_MIXED,
  TOTAL_RENDERS_LABEL,
  TRAFFIC_COUNTRY_TITLE,
  TRAFFIC_DAYS_TITLE,
  TRAFFIC_LANDING_TITLE,
  TRAFFIC_NOTE,
  TRAFFIC_SPLIT_TITLE,
  TRAFFIC_TITLE,
  rulesLabelOf,
} from "@/lib/erp/analytics/analytics-texts";
import {
  countryRowsOf,
  dayRowsOf,
  landingRowsOf,
  ratioBps,
  trafficSummaryOf,
} from "@/lib/erp/analytics/derive";
import { getTrafficReport } from "@/lib/erp/analytics/traffic.functions";
import type { TrafficReport } from "@/lib/erp/analytics/traffic-types";
import { RenderKind } from "@/lib/shared/analytics/render-constants";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf, percentOfBps } from "./format";
import { ReportBody } from "./report-body";

const isKind = (value: string): value is RenderKind =>
  Object.values<string>(RenderKind).includes(value);
const kindLabelOf = (key: string) => (isKind(key) ? KIND_LABEL[key] : key);

function Group({
  title,
  caption,
  firstColumn,
  rows,
}: {
  title: string;
  caption: string;
  firstColumn: string;
  rows: { label: string; human: number; bots: number; total: number }[];
}) {
  return (
    <SectionCard title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{EMPTY}</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">{firstColumn}</TableHead>
              <TableHead scope="col" className="text-right">
                {COL_HUMAN}
              </TableHead>
              <TableHead scope="col" className="text-right">
                {COL_BOTS}
              </TableHead>
              <TableHead scope="col" className="text-right">
                {COL_TOTAL}
              </TableHead>
              <TableHead scope="col" className="text-right">
                {COL_BOT_SHARE}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.label}>
                <TableHead scope="row" className="font-normal text-foreground">
                  {row.label}
                </TableHead>
                <TableCell className="text-right">{cellOf(row.human)}</TableCell>
                <TableCell className="text-right">{cellOf(row.bots)}</TableCell>
                <TableCell className="text-right">{cellOf(row.total)}</TableCell>
                <TableCell className="text-right">
                  {percentOfBps(ratioBps(row.bots, row.total))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </SectionCard>
  );
}

function TrafficContent({ report }: { report: TrafficReport }) {
  const summary = trafficSummaryOf(report.rows);
  const label = rulesLabelOf(report.rule_versions);
  if (summary.total === 0) return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <div className="space-y-4">
      <SectionCard title={TRAFFIC_SPLIT_TITLE}>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">{TOTAL_RENDERS_LABEL}</dt>
            <dd className="text-2xl font-semibold">{cellOf(summary.total)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{COL_HUMAN}</dt>
            <dd className="text-2xl font-semibold">{cellOf(summary.human)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{COL_BOTS}</dt>
            <dd className="text-2xl font-semibold">{cellOf(summary.bots)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              {BOT_SHARE_LABEL} ({label})
            </dt>
            <dd className="text-2xl font-semibold">{percentOfBps(summary.botShareBps)}</dd>
          </div>
        </dl>
        {report.rule_versions.length > 1 ? (
          <p className="mt-3 text-xs text-muted-foreground">{RULES_MIXED}</p>
        ) : null}
      </SectionCard>
      <Group
        title={TRAFFIC_DAYS_TITLE}
        caption={TRAFFIC_DAYS_TITLE}
        firstColumn={COL_DAY}
        rows={dayRowsOf(report.rows).map((row) => ({ ...row, label: row.day }))}
      />
      <Group
        title={TRAFFIC_COUNTRY_TITLE}
        caption={TRAFFIC_COUNTRY_TITLE}
        firstColumn={COL_COUNTRY}
        rows={countryRowsOf(report.rows).map((row) => ({ ...row, label: row.key }))}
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
      <p className="text-sm text-muted-foreground">
        <strong>{TRAFFIC_TITLE}.</strong> {TRAFFIC_NOTE}
      </p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
      >
        {(report) => <TrafficContent report={report} />}
      </ReportBody>
    </div>
  );
}
