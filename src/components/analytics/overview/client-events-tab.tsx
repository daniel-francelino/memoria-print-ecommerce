import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/shared/admin/section-card";
import { SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import {
  CLIENT_COLLECTIONS_TITLE,
  CLIENT_DAYS_TITLE,
  CLIENT_NOTE,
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
  EMPTY,
  REMOVED_ITEM,
  clientSinceOf,
} from "@/lib/analytics/overview/analytics-texts";
import {
  ClientCellKind,
  clientEventsViewOf,
  type ClientCell,
  type ClientEventsView,
} from "@/lib/analytics/overview/client-derive";
import { getClientEventsReport } from "@/lib/analytics/overview/client-events.functions";
import type { ClientEventsReport } from "@/lib/analytics/overview/client-types";
import { getItemsReport } from "@/lib/analytics/overview/traffic.functions";
import { QueryKey } from "@/lib/shared/query-keys";
import { formatDayOf } from "./format";
import { InlineEmpty } from "./inline-empty";
import { ReportBody } from "./report-body";
import { ReportTable, type ReportColumn } from "./report-table";
import { ClientEventsSkeleton } from "./report-skeletons";

const textOf = (cell: ClientCell) =>
  cell.kind === ClientCellKind.Small ? SMALL_CELL_TEXT : String(cell.value);

type DayEntry = ClientEventsView["days"][number];
type ProductEntry = ClientEventsView["products"][number];
type CollectionEntry = ClientEventsView["collections"][number];

const DAY_COLUMNS: readonly ReportColumn<DayEntry>[] = [
  { header: COL_DAY, cell: (entry) => formatDayOf(entry.day) },
  { header: COL_CLIENT_PRODUCT_VIEWS, end: true, cell: (entry) => textOf(entry.productViews) },
  {
    header: COL_CLIENT_COLLECTION_VIEWS,
    end: true,
    cell: (entry) => textOf(entry.collectionViews),
  },
  { header: COL_CLIENT_ADD, end: true, cell: (entry) => textOf(entry.addToBag) },
  { header: COL_CLIENT_BAG_VIEWS, end: true, cell: (entry) => textOf(entry.bagViews) },
];

const PRODUCT_COLUMNS: readonly ReportColumn<ProductEntry>[] = [
  { header: COL_ITEM, cell: (entry) => entry.name },
  { header: COL_CLIENT_VIEWS, end: true, cell: (entry) => textOf(entry.views) },
  { header: COL_CLIENT_CLICKS_PAGE, end: true, cell: (entry) => textOf(entry.clicksProductPage) },
  { header: COL_CLIENT_CLICKS_CARD, end: true, cell: (entry) => textOf(entry.clicksCard) },
];

const COLLECTION_COLUMNS: readonly ReportColumn<CollectionEntry>[] = [
  { header: COL_ITEM, cell: (entry) => entry.name },
  { header: COL_CLIENT_VIEWS, end: true, cell: (entry) => textOf(entry.views) },
];

const DAYS_MAX_HEIGHT = "max-h-96";

function DaysTable({ view }: { view: ClientEventsView }) {
  if (view.days.length === 0) return <InlineEmpty text={EMPTY} />;
  return (
    <ReportTable
      caption={CLIENT_DAYS_TITLE}
      columns={DAY_COLUMNS}
      rows={view.days}
      rowKey={(entry) => entry.day}
      maxHeight={DAYS_MAX_HEIGHT}
    />
  );
}

function ProductsTable({ view }: { view: ClientEventsView }) {
  if (view.products.length === 0) return <InlineEmpty text={EMPTY} />;
  return (
    <ReportTable
      caption={CLIENT_PRODUCTS_TITLE}
      columns={PRODUCT_COLUMNS}
      rows={view.products}
      rowKey={(entry) => entry.id}
    />
  );
}

function CollectionsTable({ view }: { view: ClientEventsView }) {
  if (view.collections.length === 0) return <InlineEmpty text={EMPTY} />;
  return (
    <ReportTable
      caption={CLIENT_COLLECTIONS_TITLE}
      columns={COLLECTION_COLUMNS}
      rows={view.collections}
      rowKey={(entry) => entry.id}
    />
  );
}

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
  return (
    <div className="space-y-4">
      {report.enabled ? null : (
        <AlertBanner variant="warning" title={CLIENT_OFF_TITLE}>
          {CLIENT_OFF_TEXT}
        </AlertBanner>
      )}
      <p className="text-xs text-muted-foreground">{clientSinceOf(report.events_since)}</p>
      <SectionCard title={CLIENT_DAYS_TITLE}>
        <DaysTable view={view} />
      </SectionCard>
      <SectionCard title={CLIENT_PRODUCTS_TITLE}>
        <ProductsTable view={view} />
      </SectionCard>
      <SectionCard title={CLIENT_COLLECTIONS_TITLE}>
        <CollectionsTable view={view} />
      </SectionCard>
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
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{CLIENT_NOTE}</p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
        skeleton={<ClientEventsSkeleton />}
      >
        {(report) => (
          <ClientContent report={report} products={products} collections={collections} />
        )}
      </ReportBody>
    </div>
  );
}
