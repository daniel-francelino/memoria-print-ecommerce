import { useQuery } from "@tanstack/react-query";
import { FileX, EyeOff } from "lucide-react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { KpiItem, KpiRow } from "@/components/shared/admin/kpi-row";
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
  type ActorCounts,
  type BotItemRow,
  type CrawlerRow,
} from "@/lib/analytics/overview/derive";
import { getItemsReport, getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import { RenderKind } from "@/lib/shared/analytics/render-constants";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf } from "@/components/analytics/overview/format";
import { InlineEmpty } from "./inline-empty";
import { ReportBody } from "./report-body";
import { ReportTable, type ReportColumn } from "./report-table";
import { CrawlersSkeleton, TableBlockSkeleton } from "./report-skeletons";

const actorColumns = <R extends { byActor: ActorCounts; total: number }>(): ReportColumn<R>[] => [
  ...BOT_ACTORS.map((actor) => ({
    header: ACTOR_LABEL[actor],
    end: true,
    cell: (row: R) => cellOf(row.byActor[actor]),
  })),
  { header: COL_TOTAL, end: true, cell: (row: R) => cellOf(row.total) },
];

const KIND_COLUMNS: readonly ReportColumn<CrawlerRow>[] = [
  { header: COL_PAGE, cell: (row) => KIND_LABEL[row.kind] },
  ...actorColumns<CrawlerRow>(),
];

const ITEM_COLUMNS: readonly ReportColumn<BotItemRow>[] = [
  { header: COL_ITEM, cell: (row) => row.name },
  {
    header: COL_KIND,
    cell: (row) => (row.kind === "product" ? PRODUCTS_TITLE : COLLECTIONS_TITLE),
  },
  ...actorColumns<BotItemRow>(),
];

function ByKind({ rows }: { rows: CrawlerRow[] }) {
  if (rows.length === 0) return <InlineEmpty text={EMPTY} />;
  return (
    <ReportTable
      caption={CRAWLERS_KIND_TITLE}
      columns={KIND_COLUMNS}
      rows={rows}
      rowKey={(row) => row.kind}
    />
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
      skeleton={<TableBlockSkeleton rows={4} columns={6} />}
    >
      {(report) => {
        const rows = botItemRowsOf(report, REMOVED_ITEM);
        if (rows.length === 0) {
          return <InlineEmpty text={CRAWLERS_ITEMS_EMPTY} />;
        }
        return (
          <ReportTable
            caption={CRAWLERS_ITEMS_TITLE}
            columns={ITEM_COLUMNS}
            rows={rows}
            rowKey={(row) => `${row.kind}:${row.id}`}
            scrollHint
          />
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
      <p className="text-sm text-muted-foreground">{CRAWLERS_NOTE}</p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
        skeleton={<CrawlersSkeleton />}
      >
        {(report) => (
          <div className="space-y-4">
            <SectionCard title={CRAWLERS_KIND_TITLE}>
              <div className="mb-4">
                <KpiRow>
                  <KpiItem
                    icon={FileX}
                    label={CRAWLERS_NOT_FOUND}
                    value={cellOf(botHitsOf(report.rows, RenderKind.NotFound))}
                  />
                  <KpiItem
                    icon={EyeOff}
                    label={CRAWLERS_NOINDEX}
                    value={cellOf(botHitsOf(report.rows, RenderKind.Noindex))}
                  />
                </KpiRow>
              </div>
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
