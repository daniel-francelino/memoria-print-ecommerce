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
  ACTOR_LABEL,
  COL_ITEM,
  COL_KIND,
  COL_PAGE,
  COL_TOTAL,
  COLLECTIONS_TITLE,
  CRAWLERS_ITEMS_EMPTY,
  CRAWLERS_ITEMS_TITLE,
  CRAWLERS_KIND_TITLE,
  CRAWLERS_NOINDEX,
  CRAWLERS_NOTE,
  CRAWLERS_NOT_FOUND,
  CRAWLERS_TITLE,
  EMPTY,
  KIND_LABEL,
  PRODUCTS_TITLE,
  REMOVED_ITEM,
} from "@/lib/analytics/overview/analytics-texts";
import {
  BOT_ACTORS,
  botHitsOf,
  botItemRowsOf,
  crawlerRowsOf,
} from "@/lib/analytics/overview/derive";
import { getItemsReport, getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import { RenderKind } from "@/lib/shared/analytics/render-constants";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf } from "@/components/analytics/overview/format";
import { ReportBody } from "./report-body";

function ByKind({ rows }: { rows: ReturnType<typeof crawlerRowsOf> }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <Table>
      <TableCaption className="sr-only">{CRAWLERS_KIND_TITLE}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{COL_PAGE}</TableHead>
          {BOT_ACTORS.map((actor) => (
            <TableHead key={actor} scope="col" className="text-right">
              {ACTOR_LABEL[actor]}
            </TableHead>
          ))}
          <TableHead scope="col" className="text-right">
            {COL_TOTAL}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.kind}>
            <TableHead scope="row" className="font-normal text-foreground">
              {KIND_LABEL[row.kind]}
            </TableHead>
            {BOT_ACTORS.map((actor) => (
              <TableCell key={actor} className="text-right">
                {cellOf(row.byActor[actor])}
              </TableCell>
            ))}
            <TableCell className="text-right">{cellOf(row.total)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ItemsPart({ days }: { days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopItems, days],
    queryFn: () => getItemsReport({ data: { days } }),
  });
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      failed={query.isError}
      onRetry={() => void query.refetch()}
    >
      {(report) => {
        const rows = botItemRowsOf(report, REMOVED_ITEM);
        if (rows.length === 0) {
          return <p className="text-sm text-muted-foreground">{CRAWLERS_ITEMS_EMPTY}</p>;
        }
        return (
          <Table>
            <TableCaption className="sr-only">{CRAWLERS_ITEMS_TITLE}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">{COL_ITEM}</TableHead>
                <TableHead scope="col">{COL_KIND}</TableHead>
                {BOT_ACTORS.map((actor) => (
                  <TableHead key={actor} scope="col" className="text-right">
                    {ACTOR_LABEL[actor]}
                  </TableHead>
                ))}
                <TableHead scope="col" className="text-right">
                  {COL_TOTAL}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={`${row.kind}:${row.id}`}>
                  <TableHead scope="row" className="font-normal text-foreground">
                    {row.name}
                  </TableHead>
                  <TableCell>
                    {row.kind === "product" ? PRODUCTS_TITLE : COLLECTIONS_TITLE}
                  </TableCell>
                  {BOT_ACTORS.map((actor) => (
                    <TableCell key={actor} className="text-right">
                      {cellOf(row.byActor[actor])}
                    </TableCell>
                  ))}
                  <TableCell className="text-right">{cellOf(row.total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        );
      }}
    </ReportBody>
  );
}

export function CrawlersTab({ days }: { days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopTraffic, days],
    queryFn: () => getTrafficReport({ data: { days } }),
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        <strong>{CRAWLERS_TITLE}.</strong> {CRAWLERS_NOTE}
      </p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
      >
        {(report) => (
          <div className="space-y-4">
            <SectionCard title={CRAWLERS_KIND_TITLE}>
              <dl className="mb-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">{CRAWLERS_NOT_FOUND}</dt>
                  <dd className="text-xl font-semibold">
                    {cellOf(botHitsOf(report.rows, RenderKind.NotFound))}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{CRAWLERS_NOINDEX}</dt>
                  <dd className="text-xl font-semibold">
                    {cellOf(botHitsOf(report.rows, RenderKind.Noindex))}
                  </dd>
                </div>
              </dl>
              <ByKind rows={crawlerRowsOf(report.rows)} />
            </SectionCard>
            <SectionCard title={CRAWLERS_ITEMS_TITLE}>
              <ItemsPart days={days} />
            </SectionCard>
          </div>
        )}
      </ReportBody>
    </div>
  );
}
