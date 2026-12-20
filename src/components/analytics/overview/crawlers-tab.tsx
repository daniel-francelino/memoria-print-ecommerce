import { useId, useMemo, useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Bot, Box, Boxes, FileText, Search, Table2, TriangleAlert } from "lucide-react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import {
  ACTOR_LABEL,
  COL_ITEM,
  COL_PAGE,
  COL_TOTAL,
  CRAWLERS_ITEMS_TITLE,
  CRAWLERS_KIND_TITLE,
  KIND_LABEL,
  REMOVED_ITEM,
} from "@/lib/analytics/overview/analytics-texts";
import {
  CRAWLER_ITEMS_LIMIT,
  crawlerAlertsOf,
  itemCountsOf,
  itemRowsOfKind,
  type CrawlerAlertKind,
} from "@/lib/analytics/overview/crawlers-logic";
import {
  CRAWLERS_ALERTS_LABEL,
  CRAWLERS_ACTOR_SHORT,
  CRAWLERS_ALERT_HELP,
  CRAWLERS_ALERT_NOINDEX_TITLE_NO_COUNT,
  CRAWLERS_ALERT_NOT_FOUND_TITLE_NO_COUNT,
  CRAWLERS_ITEMS_TABS_LABEL,
  CRAWLERS_KIND_CHART_NOTE,
  CRAWLERS_SEARCH_PLACEHOLDER,
  CRAWLERS_TOTAL_HEADER,
  CRAWLERS_TOTAL_TITLE,
  crawlersRowsLabelOf,
  CRAWLERS_ALERT_NOINDEX_BODY,
  CRAWLERS_ALERT_NOINDEX_TITLE,
  CRAWLERS_ALERT_NOT_FOUND_BODY,
  CRAWLERS_ALERT_NOT_FOUND_TITLE,
  CRAWLERS_CLEAR_SEARCH,
  CRAWLERS_ITEMS_EMPTY_BODY,
  CRAWLERS_ITEMS_EMPTY_TITLE,
  CRAWLERS_ITEMS_NOTE,
  CRAWLERS_ITEMS_SEARCH_LABEL,
  CRAWLERS_KIND_DATA_TITLE,
  CRAWLERS_KIND_EMPTY_BODY,
  CRAWLERS_KIND_EMPTY_TITLE,
  CRAWLERS_SMALL_NOTE,
  CRAWLERS_TAB_COLLECTIONS,
  CRAWLERS_TAB_EMPTY_BODY,
  CRAWLERS_TAB_EMPTY_TITLE,
  CRAWLERS_TAB_PRODUCTS,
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
import { NO_VALUE, SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
import { cn } from "@/lib/shared/utils";
import { cellOf } from "@/components/analytics/overview/format";
import { maskedTotalText } from "./chart-data";
import { HiddenColumns } from "./hidden-columns";
import { CrawlersSkeleton } from "./crawlers-skeleton";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import { ActorBarRows, ActorLegend } from "./actor-bars";
import { CellText } from "./count-cell";
import { InfoTip } from "./info-tip";
import { CardHeading, DataAccordionCard, SegmentedControl } from "./overview-parts";
import { TOOLBAR_SHOW_LESS, toolbarShowAllLabel } from "@/lib/analytics/overview/chart-texts";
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
    cell: (row: R) => <CellText text={cellOf(row.byActor[actor])} />,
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

const ALERT_NO_COUNT_TITLE: Record<CrawlerAlertKind, string> = {
  [RenderKind.NotFound]: CRAWLERS_ALERT_NOT_FOUND_TITLE_NO_COUNT,
  [RenderKind.Noindex]: CRAWLERS_ALERT_NOINDEX_TITLE_NO_COUNT,
};

const ALERT_STYLE: Record<CrawlerAlertKind, { box: string; icon: string }> = {
  [RenderKind.NotFound]: { box: "border-terracota/35 bg-terracota/10", icon: "text-primary" },
  [RenderKind.Noindex]: { box: "border-amarelo/50 bg-amarelo/20", icon: "text-argila" },
};

const isMaskedText = (text: string) => text === NO_VALUE || text === SMALL_CELL_TEXT;

function AlertCard({ kind, count }: { kind: CrawlerAlertKind; count: string }) {
  const style = ALERT_STYLE[kind];
  const masked = isMaskedText(count);
  return (
    <div className={cn("min-w-0 flex-[1_1_260px] rounded-2xl border p-5", style.box)}>
      <div className="flex items-center gap-2">
        <TriangleAlert className={cn("size-[22px] shrink-0", style.icon)} aria-hidden="true" />
        {masked ? null : (
          <span className="font-display text-4xl leading-none font-medium text-foreground">
            {count}
          </span>
        )}
      </div>
      <p className="mt-2 text-sm font-semibold text-foreground">
        {masked ? ALERT_NO_COUNT_TITLE[kind] : ALERT_COPY[kind].title}
        {kind === RenderKind.Noindex ? <InfoTip label={CRAWLERS_ALERT_HELP} /> : null}
      </p>
      <p className="mt-1 text-[13px] text-foreground">{ALERT_COPY[kind].body}</p>
    </div>
  );
}

function Alerts({
  rows,
  kindRows,
}: {
  rows: ReturnType<typeof crawlerAlertsOf>;
  kindRows: readonly CrawlerRow[];
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={CRAWLERS_ALERTS_LABEL} className="flex flex-wrap gap-4">
      {rows.map((alert) => (
        <AlertCard
          key={alert.kind}
          kind={alert.kind}
          count={alertCountOf(alert.kind, alert.hits, kindRows)}
        />
      ))}
    </section>
  );
}

function KindCard({ rows }: { rows: CrawlerRow[] }) {
  const trackingOff = useTrackingOff();
  return (
    <div className="space-y-4">
      <SectionCard padding="lg">
        <CardHeading
          icon={FileText}
          title={CRAWLERS_KIND_TITLE}
          description={CRAWLERS_KIND_CHART_NOTE}
        />
        <div className="mt-4">
          {rows.length === 0 ? (
            trackingOff ? (
              <ReportEmpty variant="compact" cause={ReportEmptyCause.TrackingOff} />
            ) : (
              <ReportEmpty
                variant="compact"
                icon={Bot}
                title={CRAWLERS_KIND_EMPTY_TITLE}
                description={CRAWLERS_KIND_EMPTY_BODY}
              />
            )
          ) : (
            <div className="space-y-4">
              <ActorLegend />
              <ActorBarRows rows={rows} />
              <p className="text-xs text-muted-foreground">{CRAWLERS_SMALL_NOTE}</p>
            </div>
          )}
        </div>
      </SectionCard>
      {rows.length === 0 ? null : (
        <DataAccordionCard
          icon={Table2}
          title={CRAWLERS_KIND_DATA_TITLE}
          countLabel={crawlersRowsLabelOf(rows.length)}
        >
          <ReportTable
            caption={CRAWLERS_KIND_TITLE}
            columns={KIND_COLUMNS}
            rows={rows}
            rowKey={(row) => row.kind}
            scrollHint
          />
        </DataAccordionCard>
      )}
    </div>
  );
}

function ItemsTable({ rows }: { rows: BotItemRow[] }) {
  const [tab, setTab] = useState<ItemKind>("product");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const searchId = useId();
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
      header: CRAWLERS_ACTOR_SHORT[actor],
      title: ACTOR_LABEL[actor],
      end: true,
      cell: (row: BotItemRow) => <CellText text={cellOf(row.byActor[actor])} />,
    })),
    {
      header: CRAWLERS_TOTAL_HEADER,
      title: CRAWLERS_TOTAL_TITLE,
      end: true,
      cell: (row: BotItemRow) => <strong className="font-semibold">{actorTotalText(row)}</strong>,
    },
  ];
  const reveal = (key: string) => setRevealed((current) => new Set([...current, key]));
  const tabs = [
    { value: "product" as ItemKind, label: `${CRAWLERS_TAB_PRODUCTS} (${counts.product})` },
    {
      value: "collection" as ItemKind,
      label: `${CRAWLERS_TAB_COLLECTIONS} (${counts.collection})`,
    },
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          tabs
          label={CRAWLERS_ITEMS_TABS_LABEL}
          options={tabs}
          value={tab}
          onChange={(value) => {
            setTab(value);
            setShowAll(false);
          }}
        />
        <div className="relative min-w-0 flex-[1_1_220px] sm:max-w-xs">
          <label htmlFor={searchId} className="sr-only">
            {CRAWLERS_ITEMS_SEARCH_LABEL}
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={searchId}
            type="search"
            value={query}
            placeholder={CRAWLERS_SEARCH_PLACEHOLDER}
            className="h-11 rounded-xl border-border bg-card pl-9"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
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
          fit
          caption={CRAWLERS_ITEMS_TITLE}
          columns={tableColumns}
          rows={visibleRows}
          rowKey={(row) => `${row.kind}:${row.id}`}
          scrollHint
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <HiddenColumns
          headers={columns.hidden.map((column) => ({ key: column.key, header: column.header }))}
          onShow={reveal}
        />
        {filtered.length > CRAWLER_ITEMS_LIMIT ? (
          <Button
            type="button"
            variant="outline"
            className="ml-auto h-11 rounded-xl border-border bg-card"
            aria-expanded={showAll}
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? TOOLBAR_SHOW_LESS : toolbarShowAllLabel(filtered.length)}
          </Button>
        ) : null}
      </div>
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
            <KindCard rows={crawlerRowsOf(report.rows)} />
            <SectionCard padding="lg">
              <CardHeading
                icon={Box}
                title={CRAWLERS_ITEMS_TITLE}
                description={CRAWLERS_ITEMS_NOTE}
              />
              <div className="mt-4">
                <ItemsPart query={items} />
              </div>
            </SectionCard>
          </div>
        )}
      </ReportBody>
    </div>
  );
}
