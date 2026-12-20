import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Package, ShieldCheck, Layers } from "lucide-react";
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
  CONSENT_DAYS_DATA_TITLE,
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
import { CollapsibleData } from "./collapsible-data";
import {
  CONSENT_SERIES,
  clientCountOf,
  dayCellsOf,
  eventsTotalTextOf,
  isZeroCell,
  sinceDateOf,
} from "./consent-logic";
import { DayBarsChart } from "./day-bars-chart";
import { formatDayOf } from "./format";
import { HiddenColumns } from "./hidden-columns";
import { ClientEventsSkeleton } from "./client-events-skeleton";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import { TableToolbar } from "./table-toolbar";
import { filterRows, limitRows, resolveColumns, type ToolbarColumn } from "./table-logic";

type DayEntry = ClientEventsView["days"][number];
type ProductEntry = ClientEventsView["products"][number];
type CollectionEntry = ClientEventsView["collections"][number];

const DAYS_MAX_HEIGHT = "max-h-96";
const ROW_LIMIT = 10;

function CellText({ cell }: { cell: ClientCell }) {
  if (cell.kind === ClientCellKind.Small) {
    return (
      <span className="inline-block min-w-9 rounded-full bg-muted px-2 py-0.5 text-center text-xs text-muted-foreground">
        {SMALL_CELL_TEXT}
        <span className="sr-only"> ({CONSENT_SMALL_SR})</span>
      </span>
    );
  }
  if (isZeroCell(cell)) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">{CONSENT_ZERO_GLYPH}</span>
        <span className="sr-only">{CONSENT_ZERO_SR}</span>
      </span>
    );
  }
  return <span className="font-medium tabular-nums">{cell.value}</span>;
}

const DAY_COLUMNS: readonly ReportColumn<DayEntry>[] = [
  { header: COL_DAY, cell: (entry) => formatDayOf(entry.day) },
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
  return (
    <SectionCard title={CLIENT_DAYS_TITLE} icon={CalendarDays}>
      <p className="-mt-2 text-sm text-muted-foreground">{CONSENT_DAYS_SUBTITLE}</p>
      {view.days.length === 0 ? (
        <ReportEmpty
          variant="compact"
          title={CONSENT_DAYS_EMPTY_TITLE}
          description={CONSENT_DAYS_EMPTY_TEXT}
        />
      ) : (
        <>
          <DayBarsChart cells={cells} series={CONSENT_SERIES} mode="absolute" />
          <CollapsibleData title={CONSENT_DAYS_DATA_TITLE} rows={view.days.length}>
            <ReportTable
              caption={CLIENT_DAYS_TITLE}
              columns={DAY_COLUMNS}
              rows={view.days}
              rowKey={(entry) => entry.day}
              maxHeight={DAYS_MAX_HEIGHT}
              scrollHint
            />
          </CollapsibleData>
        </>
      )}
    </SectionCard>
  );
}

function ItemsTable<R extends { id: string; name: string }>({
  caption,
  searchLabel,
  emptyTitle,
  emptyText,
  rows,
  columns,
  toolbarColumns,
}: {
  caption: string;
  searchLabel: string;
  emptyTitle: string;
  emptyText: string;
  rows: readonly R[];
  columns: readonly (ReportColumn<R> & { key: string })[];
  toolbarColumns: readonly ToolbarColumn<R>[];
}) {
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  if (rows.length === 0) {
    return <ReportEmpty variant="compact" title={emptyTitle} description={emptyText} />;
  }
  const { hidden } = resolveColumns(rows, toolbarColumns, revealed);
  const hiddenKeys = new Set(hidden.map((column) => column.key));
  const shownColumns = columns.filter((column) => !hiddenKeys.has(column.key));
  const matches = filterRows(rows, query, (row) => row.name);
  const shown = limitRows(matches, ROW_LIMIT, showAll);
  return (
    <div className="space-y-3">
      <TableToolbar
        query={query}
        onQueryChange={setQuery}
        searchLabel={searchLabel}
        total={matches.length}
        limit={ROW_LIMIT}
        showAll={showAll}
        onShowAllChange={setShowAll}
      />
      {hidden.length > 0 ? (
        <HiddenColumns
          headers={hidden}
          onShow={(key) => setRevealed((current) => new Set([...current, key]))}
        />
      ) : null}
      {shown.length === 0 ? (
        <ReportEmpty variant="compact" cause={ReportEmptyCause.Filtered} />
      ) : (
        <ReportTable
          caption={caption}
          columns={shownColumns}
          rows={shown}
          rowKey={(row) => row.id}
          scrollHint
        />
      )}
    </div>
  );
}

const PRODUCT_COLUMNS: readonly (ReportColumn<ProductEntry> & { key: string })[] = [
  { key: "name", header: COL_ITEM, cell: (entry) => entry.name },
  {
    key: "views",
    header: COL_CLIENT_VIEWS,
    end: true,
    cell: (entry) => <CellText cell={entry.views} />,
  },
  {
    key: CONSENT_COLUMN_KEYS.clicksPage,
    header: COL_CLIENT_CLICKS_PAGE,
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
    header: COL_CLIENT_VIEWS,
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
  const rule = <p className="min-w-60 flex-1 text-sm text-foreground">{CONSENT_RULE_TEXT}</p>;
  if (since === null) {
    return (
      <div className="space-y-4">
        {banner}
        <SectionCard>
          <div className="flex flex-wrap items-center gap-4">
            <ShieldCheck className="size-10 text-cacto" aria-hidden="true" />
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
      <SectionCard>
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <ShieldCheck className="size-10 text-cacto" aria-hidden="true" />
            <div>
              <p className="heading-card text-4xl text-foreground">
                {eventsTotalTextOf(report.rows)}
              </p>
              <p className="text-sm text-muted-foreground">{consentTotalCaption(since)}</p>
            </div>
          </div>
          {rule}
        </div>
      </SectionCard>
      <DaysSection view={view} />
      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard title={CLIENT_PRODUCTS_TITLE} icon={Package} className="lg:col-span-2">
          <ItemsTable
            caption={CLIENT_PRODUCTS_TITLE}
            searchLabel={CONSENT_PRODUCTS_SEARCH}
            emptyTitle={CONSENT_PRODUCTS_EMPTY_TITLE}
            emptyText={CONSENT_PRODUCTS_EMPTY_TEXT}
            rows={view.products}
            columns={PRODUCT_COLUMNS}
            toolbarColumns={PRODUCT_TOOLBAR_COLUMNS}
          />
        </SectionCard>
        <SectionCard title={CLIENT_COLLECTIONS_TITLE} icon={Layers}>
          <ItemsTable
            caption={CLIENT_COLLECTIONS_TITLE}
            searchLabel={CONSENT_COLLECTIONS_SEARCH}
            emptyTitle={CONSENT_COLLECTIONS_EMPTY_TITLE}
            emptyText={CONSENT_COLLECTIONS_EMPTY_TEXT}
            rows={view.collections}
            columns={COLLECTION_COLUMNS}
            toolbarColumns={[]}
          />
        </SectionCard>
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
