import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Package, ShieldCheck, Layers, type LucideIcon } from "lucide-react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
import {
  CLIENT_COLLECTIONS_TITLE,
  CLIENT_DAYS_TITLE,
  CLIENT_OFF_TEXT,
  CLIENT_OFF_TITLE,
  CLIENT_PRODUCTS_TITLE,
  COL_CLIENT_ADD,
  COL_CLIENT_BAG_VIEWS,
  COL_CLIENT_CLICKS_CARD,
  COL_CLIENT_CLICKS_PAGE,
  COL_CLIENT_COLLECTION_VIEWS,
  COL_CLIENT_PRODUCT_VIEWS,
  COL_CLIENT_VIEWS,
  COL_DAY,
  COL_ITEM,
  REMOVED_ITEM,
} from "@/lib/analytics/overview/analytics-texts";
import {
  CONSENT_COLLECTIONS_EMPTY_TEXT,
  CONSENT_COLLECTIONS_EMPTY_TITLE,
  CONSENT_COLLECTIONS_SEARCH,
  CONSENT_COLUMN_KEYS,
  CONSENT_CHART_HIDE,
  CONSENT_CHART_SHOW,
  CONSENT_CLICKS_PAGE_SHORT,
  CONSENT_COLLECTIONS_SUBTITLE,
  CONSENT_COLLECTIONS_TITLE,
  CONSENT_PRODUCTS_SUBTITLE,
  CONSENT_PRODUCTS_TITLE,
  CONSENT_SEARCH_PLACEHOLDER,
  CONSENT_VIEWS_SHORT,
  CONSENT_DAYS_EMPTY_TEXT,
  CONSENT_DAYS_EMPTY_TITLE,
  CONSENT_DAYS_SUBTITLE,
  CONSENT_FOOTNOTE,
  CONSENT_PRODUCTS_EMPTY_TEXT,
  CONSENT_PRODUCTS_EMPTY_TITLE,
  CONSENT_PRODUCTS_SEARCH,
  CONSENT_RULE_TEXT,
  CONSENT_SMALL_SR,
  CONSENT_ZERO_GLYPH,
  CONSENT_ZERO_SR,
  consentTotalCaption,
} from "@/lib/analytics/overview/consent-texts";
import {
  ClientCellKind,
  clientEventsViewOf,
  type ClientCell,
  type ClientEventsView,
} from "@/lib/analytics/overview/client-derive";
import { getClientEventsReport } from "@/lib/analytics/overview/client-events.functions";
import type { ClientEventsReport } from "@/lib/analytics/overview/client-types";
import { getItemsReport } from "@/lib/analytics/overview/traffic.functions";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { SearchField } from "./search-field";
import { CardHeading } from "./overview-parts";
import { Button } from "@/components/shared/ui/button";
import { TOOLBAR_SHOW_LESS, toolbarShowAllLabel } from "@/lib/analytics/overview/chart-texts";
import {
  CONSENT_SERIES,
  clientCountOf,
  dayCellsOf,
  eventsTotalDisplayOf,
  hasLargeDayValue,
  hasSmallCellIn,
  isZeroCell,
  sinceDateOf,
} from "./consent-logic";
import { DayBarsChart } from "./day-bars-chart";
import { dayMonthOf } from "./format";
import { HiddenColumns } from "./hidden-columns";
import { ClientEventsSkeleton } from "./client-events-skeleton";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import { filterRows, limitRows, resolveColumns, type ToolbarColumn } from "./table-logic";

type DayEntry = ClientEventsView["days"][number];
type ProductEntry = ClientEventsView["products"][number];
type CollectionEntry = ClientEventsView["collections"][number];

const DAYS_MAX_HEIGHT = "max-h-96";
const ROW_LIMIT = 10;
const SEARCH_MIN_ROWS = 5;

function CellText({ cell }: { cell: ClientCell }) {
  if (cell.kind === ClientCellKind.Small) {
    return (
      <span className="inline-block min-w-[34px] rounded-full bg-areia-escura px-2 py-0.5 text-center text-xs text-muted-foreground">
        {SMALL_CELL_TEXT}
        <span className="sr-only"> ({CONSENT_SMALL_SR})</span>
      </span>
    );
  }
  if (isZeroCell(cell)) {
    return (
      <span className="text-tinta-suave">
        <span aria-hidden="true">{CONSENT_ZERO_GLYPH}</span>
        <span className="sr-only">{CONSENT_ZERO_SR}</span>
      </span>
    );
  }
  return <span className="font-medium tabular-nums">{cell.value}</span>;
}

const DAY_COLUMNS: readonly ReportColumn<DayEntry>[] = [
  { header: COL_DAY, cell: (entry) => dayMonthOf(entry.day) },
  {
    header: COL_CLIENT_PRODUCT_VIEWS,
    end: true,
    cell: (entry) => <CellText cell={entry.productViews} />,
  },
  {
    header: COL_CLIENT_COLLECTION_VIEWS,
    end: true,
    cell: (entry) => <CellText cell={entry.collectionViews} />,
  },
  { header: COL_CLIENT_ADD, end: true, cell: (entry) => <CellText cell={entry.addToBag} /> },
  { header: COL_CLIENT_BAG_VIEWS, end: true, cell: (entry) => <CellText cell={entry.bagViews} /> },
];

function DaysSection({ view }: { view: ClientEventsView }) {
  const cells = useMemo(() => dayCellsOf(view.days), [view.days]);
  const [chartOpen, setChartOpen] = useState(false);
  const chartAvailable = hasLargeDayValue(view.days);
  return (
    <SectionCard padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardHeading
          icon={CalendarDays}
          title={CLIENT_DAYS_TITLE}
          description={CONSENT_DAYS_SUBTITLE}
        />
        {chartAvailable ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-xl border-border bg-card"
            aria-expanded={chartOpen}
            onClick={() => setChartOpen((open) => !open)}
          >
            {chartOpen ? CONSENT_CHART_HIDE : CONSENT_CHART_SHOW}
          </Button>
        ) : null}
      </div>
      <div className="mt-4 space-y-4">
        {view.days.length === 0 ? (
          <ReportEmpty
            variant="compact"
            title={CONSENT_DAYS_EMPTY_TITLE}
            description={CONSENT_DAYS_EMPTY_TEXT}
          />
        ) : (
          <>
            {chartAvailable && chartOpen ? (
              <DayBarsChart cells={cells} series={CONSENT_SERIES} mode="absolute" />
            ) : null}
            <ReportTable
              fit
              caption={CLIENT_DAYS_TITLE}
              columns={DAY_COLUMNS}
              rows={view.days}
              rowKey={(entry) => entry.day}
              maxHeight={DAYS_MAX_HEIGHT}
              scrollHint
            />
          </>
        )}
      </div>
    </SectionCard>
  );
}

function ItemsCard<R extends { id: string; name: string }>({
  icon,
  title,
  subtitle,
  caption,
  searchLabel,
  emptyTitle,
  emptyText,
  rows,
  columns,
  toolbarColumns,
  className,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  caption: string;
  searchLabel: string;
  emptyTitle: string;
  emptyText: string;
  rows: readonly R[];
  columns: readonly (ReportColumn<R> & { key: string })[];
  toolbarColumns: readonly ToolbarColumn<R>[];
  className: string;
}) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const { hidden } = resolveColumns(rows, toolbarColumns, revealed);
  const hiddenKeys = new Set(hidden.map((column) => column.key));
  const shownColumns = columns.filter((column) => !hiddenKeys.has(column.key));
  const matches = filterRows(rows, query, (row) => row.name);
  const shown = limitRows(matches, ROW_LIMIT, showAll);
  return (
    <SectionCard padding="lg" className={className}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardHeading icon={icon} title={title} description={subtitle} />
        {rows.length > SEARCH_MIN_ROWS ? (
          <SearchField
            value={query}
            onChange={setQuery}
            label={searchLabel}
            placeholder={CONSENT_SEARCH_PLACEHOLDER}
            className="min-w-0 flex-[1_1_180px] sm:max-w-[220px]"
          />
        ) : null}
      </div>
      <div className="mt-4 space-y-3">
        {rows.length === 0 ? (
          <ReportEmpty variant="compact" title={emptyTitle} description={emptyText} />
        ) : shown.length === 0 ? (
          <ReportEmpty variant="compact" cause={ReportEmptyCause.Filtered} />
        ) : (
          <ReportTable
            fit
            caption={caption}
            columns={shownColumns}
            rows={shown}
            rowKey={(row) => row.id}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <HiddenColumns
            headers={hidden}
            onShow={(key) => setRevealed((current) => new Set([...current, key]))}
          />
          {matches.length > ROW_LIMIT ? (
            <Button
              type="button"
              variant="outline"
              className="ml-auto h-11 rounded-xl border-border bg-card"
              aria-expanded={showAll}
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? TOOLBAR_SHOW_LESS : toolbarShowAllLabel(matches.length)}
            </Button>
          ) : null}
        </div>
      </div>
    </SectionCard>
  );
}

const PRODUCT_COLUMNS: readonly (ReportColumn<ProductEntry> & { key: string })[] = [
  { key: "name", header: COL_ITEM, cell: (entry) => entry.name },
  {
    key: "views",
    header: CONSENT_VIEWS_SHORT,
    title: COL_CLIENT_VIEWS,
    end: true,
    cell: (entry) => <CellText cell={entry.views} />,
  },
  {
    key: CONSENT_COLUMN_KEYS.clicksPage,
    header: CONSENT_CLICKS_PAGE_SHORT,
    title: COL_CLIENT_CLICKS_PAGE,
    end: true,
    cell: (entry) => <CellText cell={entry.clicksProductPage} />,
  },
  {
    key: CONSENT_COLUMN_KEYS.clicksCard,
    header: COL_CLIENT_CLICKS_CARD,
    end: true,
    cell: (entry) => <CellText cell={entry.clicksCard} />,
  },
];

const PRODUCT_TOOLBAR_COLUMNS: readonly ToolbarColumn<ProductEntry>[] = [
  {
    key: CONSENT_COLUMN_KEYS.clicksPage,
    header: COL_CLIENT_CLICKS_PAGE,
    hideWhenEmpty: true,
    valueOf: (entry) => clientCountOf(entry.clicksProductPage),
  },
  {
    key: CONSENT_COLUMN_KEYS.clicksCard,
    header: COL_CLIENT_CLICKS_CARD,
    hideWhenEmpty: true,
    valueOf: (entry) => clientCountOf(entry.clicksCard),
  },
];

const COLLECTION_COLUMNS: readonly (ReportColumn<CollectionEntry> & { key: string })[] = [
  { key: "name", header: COL_ITEM, cell: (entry) => entry.name },
  {
    key: "views",
    header: CONSENT_VIEWS_SHORT,
    title: COL_CLIENT_VIEWS,
    end: true,
    cell: (entry) => <CellText cell={entry.views} />,
  },
];

function ClientContent({
  report,
  products,
  collections,
}: {
  report: ClientEventsReport;
  products: ReadonlyMap<string, string>;
  collections: ReadonlyMap<string, string>;
}) {
  const view = clientEventsViewOf(report, { products, collections, removed: REMOVED_ITEM });
  const since = sinceDateOf(report.events_since);
  const banner = report.enabled ? null : (
    <AlertBanner variant="warning" title={CLIENT_OFF_TITLE}>
      {CLIENT_OFF_TEXT}
    </AlertBanner>
  );
  const rule = (
    <p className="min-w-0 flex-[1_1_360px] text-sm leading-relaxed text-foreground">
      {CONSENT_RULE_TEXT}
    </p>
  );
  if (since === null) {
    return (
      <div className="space-y-4">
        {banner}
        <SectionCard padding="lg">
          <div className="flex flex-wrap items-center gap-4">
            <ShieldCheck className="size-10 text-cacto" strokeWidth={1.8} aria-hidden="true" />
            {rule}
          </div>
        </SectionCard>
        <ReportEmpty
          cause={report.enabled ? ReportEmptyCause.NoConsent : ReportEmptyCause.TrackingOff}
        />
        <p className="text-xs text-muted-foreground">{CONSENT_FOOTNOTE}</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {banner}
      <SectionCard padding="lg">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <ShieldCheck className="size-10 text-cacto" strokeWidth={1.8} aria-hidden="true" />
            <div>
              <p className="font-display text-5xl leading-none font-medium text-foreground">
                {eventsTotalDisplayOf(report.rows, hasSmallCellIn(view))}
              </p>
              <p className="mt-1 text-[13px] text-muted-foreground">{consentTotalCaption(since)}</p>
            </div>
          </div>
          {rule}
        </div>
      </SectionCard>
      <DaysSection view={view} />
      <div className="flex flex-wrap items-start gap-4">
        <ItemsCard
          className="min-w-0 flex-[2_1_520px]"
          icon={Package}
          title={CONSENT_PRODUCTS_TITLE}
          subtitle={CONSENT_PRODUCTS_SUBTITLE}
          caption={CLIENT_PRODUCTS_TITLE}
          searchLabel={CONSENT_PRODUCTS_SEARCH}
          emptyTitle={CONSENT_PRODUCTS_EMPTY_TITLE}
          emptyText={CONSENT_PRODUCTS_EMPTY_TEXT}
          rows={view.products}
          columns={PRODUCT_COLUMNS}
          toolbarColumns={PRODUCT_TOOLBAR_COLUMNS}
        />
        <ItemsCard
          className="min-w-0 flex-[1_1_280px]"
          icon={Layers}
          title={CONSENT_COLLECTIONS_TITLE}
          subtitle={CONSENT_COLLECTIONS_SUBTITLE}
          caption={CLIENT_COLLECTIONS_TITLE}
          searchLabel={CONSENT_COLLECTIONS_SEARCH}
          emptyTitle={CONSENT_COLLECTIONS_EMPTY_TITLE}
          emptyText={CONSENT_COLLECTIONS_EMPTY_TEXT}
          rows={view.collections}
          columns={COLLECTION_COLUMNS}
          toolbarColumns={[]}
        />
      </div>
      <p className="text-xs text-muted-foreground">{CONSENT_FOOTNOTE}</p>
    </div>
  );
}

export function ClientEventsTab({ days }: { days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopClientEvents, days],
    queryFn: () => getClientEventsReport({ data: { days } }),
  });
  const items = useQuery({
    queryKey: [QueryKey.ShopItems, days],
    queryFn: () => getItemsReport({ data: { days } }),
  });
  const itemsReport = items.data?.ok ? items.data.report : null;
  const products = new Map(itemsReport?.products.map((entry) => [entry.id, entry.name]));
  const collections = new Map(itemsReport?.collections.map((entry) => [entry.id, entry.name]));
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      fetching={query.isFetching}
      failed={query.isError}
      onRetry={() => void query.refetch()}
      skeleton={<ClientEventsSkeleton />}
    >
      {(report) => <ClientContent report={report} products={products} collections={collections} />}
    </ReportBody>
  );
}
