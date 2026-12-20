import { useMemo, useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Bot, Boxes } from "lucide-react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  ACTOR_LABEL,
  COL_ITEM,
  COL_PAGE,
  COL_TOTAL,
  CRAWLERS_ITEMS_TITLE,
  CRAWLERS_KIND_TITLE,
  CRAWLERS_NOTE,
  KIND_LABEL,
  REMOVED_ITEM,
} from "@/lib/analytics/overview/analytics-texts";
import {
  CRAWLER_ITEMS_LIMIT,
  actorSegmentsOf,
  crawlerAlertsOf,
  itemCountsOf,
  itemRowsOfKind,
  type CrawlerAlertKind,
} from "@/lib/analytics/overview/crawlers-logic";
import {
  CRAWLERS_ALERTS_LABEL,
  CRAWLERS_ALERT_HELP,
  CRAWLERS_ALERT_NOINDEX_BODY,
  CRAWLERS_ALERT_NOINDEX_TITLE,
  CRAWLERS_ALERT_NOT_FOUND_BODY,
  CRAWLERS_ALERT_NOT_FOUND_TITLE,
  CRAWLERS_CLEAR_SEARCH,
  CRAWLERS_ITEMS_EMPTY_BODY,
  CRAWLERS_ITEMS_EMPTY_TITLE,
  CRAWLERS_ITEMS_NOTE,
  CRAWLERS_ITEMS_SEARCH_LABEL,
  CRAWLERS_KIND_CHART_NOTE,
  CRAWLERS_KIND_DATA_TITLE,
  CRAWLERS_KIND_EMPTY_BODY,
  CRAWLERS_KIND_EMPTY_TITLE,
  CRAWLERS_SMALL_NOTE,
  CRAWLERS_TAB_COLLECTIONS,
  CRAWLERS_TAB_EMPTY_BODY,
  CRAWLERS_TAB_EMPTY_TITLE,
  CRAWLERS_TAB_PRODUCTS,
  crawlersAlertTitle,
} from "@/lib/analytics/overview/crawlers-texts";
import {
  BOT_ACTORS,
  botItemRowsOf,
  crawlerRowsOf,
  type ActorCounts,
  type BotItemRow,
  type CrawlerRow,
  type ItemKind,
} from "@/lib/analytics/overview/derive";
import { getItemsReport, getTrafficReport } from "@/lib/analytics/overview/traffic.functions";
import { RenderKind } from "@/lib/shared/analytics/render-constants";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf } from "@/components/analytics/overview/format";
import { maskedTotalText } from "./chart-data";
import { CollapsibleData } from "./collapsible-data";
import { HiddenColumns } from "./hidden-columns";
import { CrawlersSkeleton } from "./crawlers-skeleton";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import { StackedBar } from "./stacked-bar";
import { TableToolbar } from "./table-toolbar";
import { filterRows, limitRows, resolveColumns, type ToolbarColumn } from "./table-logic";
import { useTrackingOff } from "./use-tracking-off";

type ItemsResult = Awaited<ReturnType<typeof getItemsReport>>;

const ALERT_COPY: Record<CrawlerAlertKind, { title: string; body: string }> = {
  [RenderKind.NotFound]: {
    title: CRAWLERS_ALERT_NOT_FOUND_TITLE,
    body: CRAWLERS_ALERT_NOT_FOUND_BODY,
  },
  [RenderKind.Noindex]: {
    title: CRAWLERS_ALERT_NOINDEX_TITLE,
    body: CRAWLERS_ALERT_NOINDEX_BODY,
  },
};

const actorTotalText = (row: { byActor: ActorCounts; total: number }) =>
  maskedTotalText(
    BOT_ACTORS.map((actor) => row.byActor[actor]),
    row.total,
  );

const actorColumns = <R extends { byActor: ActorCounts; total: number }>(): ReportColumn<R>[] => [
  ...BOT_ACTORS.map((actor) => ({
    header: ACTOR_LABEL[actor],
    end: true,
    cell: (row: R) => cellOf(row.byActor[actor]),
  })),
  { header: COL_TOTAL, end: true, cell: (row: R) => actorTotalText(row) },
];

const KIND_COLUMNS: readonly ReportColumn<CrawlerRow>[] = [
  { header: COL_PAGE, cell: (row) => KIND_LABEL[row.kind] },
  ...actorColumns<CrawlerRow>(),
];

const ITEM_TOOLBAR_COLUMNS: readonly ToolbarColumn<BotItemRow>[] = BOT_ACTORS.map((actor) => ({
  key: actor,
  header: ACTOR_LABEL[actor],
  hideWhenEmpty: true,
  valueOf: (row: BotItemRow) => row.byActor[actor],
}));

const alertCountOf = (kind: CrawlerAlertKind, hits: number, kindRows: readonly CrawlerRow[]) => {
  const row = kindRows.find((entry) => entry.kind === kind);
  return row ? actorTotalText(row) : cellOf(hits);
};

function Alerts({
  rows,
  kindRows,
}: {
  rows: ReturnType<typeof crawlerAlertsOf>;
  kindRows: readonly CrawlerRow[];
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={CRAWLERS_ALERTS_LABEL} className="space-y-3">
      {rows.map((alert) => (
        <AlertBanner
          key={alert.kind}
          variant="warning"
          title={crawlersAlertTitle(
            alertCountOf(alert.kind, alert.hits, kindRows),
            ALERT_COPY[alert.kind].title,
          )}
        >
          <p>{ALERT_COPY[alert.kind].body}</p>
          {alert.kind === RenderKind.Noindex ? (
            <p className="text-xs text-muted-foreground">{CRAWLERS_ALERT_HELP}</p>
          ) : null}
        </AlertBanner>
      ))}
    </section>
  );
}

function ByKind({ rows }: { rows: CrawlerRow[] }) {
  const trackingOff = useTrackingOff();
  if (rows.length === 0) {
    return trackingOff ? (
      <ReportEmpty variant="compact" cause={ReportEmptyCause.TrackingOff} />
    ) : (
      <ReportEmpty
        variant="compact"
        icon={Bot}
        title={CRAWLERS_KIND_EMPTY_TITLE}
        description={CRAWLERS_KIND_EMPTY_BODY}
      />
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{CRAWLERS_KIND_CHART_NOTE}</p>
      <ul className="space-y-4">
        {rows.map((row) => (
          <li key={row.kind} className="space-y-1">
            <p className="flex items-baseline justify-between gap-3 text-sm font-medium">
              <span>{KIND_LABEL[row.kind]}</span>
              <span className="font-mono tabular-nums">{actorTotalText(row)}</span>
            </p>
            <StackedBar items={actorSegmentsOf(row)} emptyText={CRAWLERS_KIND_EMPTY_TITLE} />
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{CRAWLERS_SMALL_NOTE}</p>
      <CollapsibleData title={CRAWLERS_KIND_DATA_TITLE} rows={rows.length}>
        <ReportTable
          caption={CRAWLERS_KIND_TITLE}
          columns={KIND_COLUMNS}
          rows={rows}
          rowKey={(row) => row.kind}
          scrollHint
        />
      </CollapsibleData>
    </div>
  );
}

function ItemsTable({ rows }: { rows: BotItemRow[] }) {
  const [tab, setTab] = useState<ItemKind>("product");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const counts = useMemo(() => itemCountsOf(rows), [rows]);
  const tabRows = useMemo(() => itemRowsOfKind(rows, tab), [rows, tab]);
  const columns = useMemo(
    () => resolveColumns(tabRows, ITEM_TOOLBAR_COLUMNS, revealed),
    [tabRows, revealed],
  );
  const filtered = useMemo(() => filterRows(tabRows, query, (row) => row.name), [tabRows, query]);
  const visibleRows = useMemo(
    () => limitRows(filtered, CRAWLER_ITEMS_LIMIT, showAll),
    [filtered, showAll],
  );
  const visibleKeys = new Set(columns.visible.map((column) => column.key));
  const tableColumns: ReportColumn<BotItemRow>[] = [
    { header: COL_ITEM, cell: (row) => row.name },
    ...BOT_ACTORS.filter((actor) => visibleKeys.has(actor)).map((actor) => ({
      header: ACTOR_LABEL[actor],
      end: true,
      cell: (row: BotItemRow) => cellOf(row.byActor[actor]),
    })),
    { header: COL_TOTAL, end: true, cell: (row: BotItemRow) => actorTotalText(row) },
  ];
  const reveal = (key: string) => setRevealed((current) => new Set([...current, key]));
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{CRAWLERS_ITEMS_NOTE}</p>
      <TableToolbar
        tabs={[
          { value: "product", label: CRAWLERS_TAB_PRODUCTS, count: counts.product },
          { value: "collection", label: CRAWLERS_TAB_COLLECTIONS, count: counts.collection },
        ]}
        activeTab={tab}
        onTabChange={(value) => {
          setTab(value === "collection" ? "collection" : "product");
          setShowAll(false);
        }}
        query={query}
        onQueryChange={setQuery}
        searchLabel={CRAWLERS_ITEMS_SEARCH_LABEL}
        total={filtered.length}
        limit={CRAWLER_ITEMS_LIMIT}
        showAll={showAll}
        onShowAllChange={setShowAll}
      />
      {tabRows.length === 0 ? (
        <ReportEmpty
          variant="compact"
          icon={Boxes}
          title={CRAWLERS_TAB_EMPTY_TITLE}
          description={CRAWLERS_TAB_EMPTY_BODY}
        />
      ) : filtered.length === 0 ? (
        <ReportEmpty
          variant="compact"
          cause={ReportEmptyCause.Filtered}
          action={
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setQuery("")}
            >
              {CRAWLERS_CLEAR_SEARCH}
            </Button>
          }
        />
      ) : (
        <ReportTable
          caption={CRAWLERS_ITEMS_TITLE}
          columns={tableColumns}
          rows={visibleRows}
          rowKey={(row) => `${row.kind}:${row.id}`}
          scrollHint
        />
      )}
      <HiddenColumns
        headers={columns.hidden.map((column) => ({ key: column.key, header: column.header }))}
        onShow={reveal}
      />
    </div>
  );
}

function ItemsPart({ query }: { query: UseQueryResult<ItemsResult> }) {
  return (
    <ReportBody
      result={query.data}
      pending={false}
      failed={query.isError}
      fetching={query.isFetching}
      onRetry={() => void query.refetch()}
    >
      {(report) => {
        const rows = botItemRowsOf(report, REMOVED_ITEM);
        if (rows.length === 0) {
          return (
            <ReportEmpty
              variant="compact"
              icon={Boxes}
              title={CRAWLERS_ITEMS_EMPTY_TITLE}
              description={CRAWLERS_ITEMS_EMPTY_BODY}
            />
          );
        }
        return <ItemsTable rows={rows} />;
      }}
    </ReportBody>
  );
}

export function CrawlersTab({ days }: { days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopTraffic, days],
    queryFn: () => getTrafficReport({ data: { days } }),
  });
  const items = useQuery({
    queryKey: [QueryKey.ShopItems, days],
    queryFn: () => getItemsReport({ data: { days } }),
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{CRAWLERS_NOTE}</p>
      <ReportBody
        result={query.data}
        pending={query.isPending || items.isPending}
        failed={query.isError}
        fetching={query.isFetching}
        onRetry={() => void query.refetch()}
        skeleton={<CrawlersSkeleton />}
      >
        {(report) => (
          <div className="space-y-4">
            <Alerts rows={crawlerAlertsOf(report.rows)} kindRows={crawlerRowsOf(report.rows)} />
            <SectionCard title={CRAWLERS_KIND_TITLE}>
              <ByKind rows={crawlerRowsOf(report.rows)} />
            </SectionCard>
            <SectionCard title={CRAWLERS_ITEMS_TITLE}>
              <ItemsPart query={items} />
            </SectionCard>
          </div>
        )}
      </ReportBody>
    </div>
  );
}
