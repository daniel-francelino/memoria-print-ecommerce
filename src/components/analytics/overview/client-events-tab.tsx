import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/shared/admin/section-card";
import { SMALL_CELL_TEXT } from "@/lib/analytics/overview/cells";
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
  CLIENT_COLLECTIONS_TITLE,
  CLIENT_DAYS_TITLE,
  CLIENT_NOTE,
  CLIENT_OFF_TEXT,
  CLIENT_OFF_TITLE,
  CLIENT_PRODUCTS_TITLE,
  CLIENT_SAMPLE_LABEL,
  CLIENT_TITLE,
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
import { ReportBody } from "./report-body";

const textOf = (cell: ClientCell) =>
  cell.kind === ClientCellKind.Small ? SMALL_CELL_TEXT : String(cell.value);

function Num({ cell }: { cell: ClientCell }) {
  return <TableCell className="text-right">{textOf(cell)}</TableCell>;
}

function Head({ children, right = true }: { children: string; right?: boolean }) {
  return (
    <TableHead scope="col" className={right ? "text-right" : undefined}>
      {children}
    </TableHead>
  );
}

function DaysTable({ view }: { view: ClientEventsView }) {
  if (view.days.length === 0) return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <Table>
      <TableCaption className="sr-only">{CLIENT_DAYS_TITLE}</TableCaption>
      <TableHeader>
        <TableRow>
          <Head right={false}>{COL_DAY}</Head>
          <Head>{COL_CLIENT_PRODUCT_VIEWS}</Head>
          <Head>{COL_CLIENT_COLLECTION_VIEWS}</Head>
          <Head>{COL_CLIENT_ADD}</Head>
          <Head>{COL_CLIENT_BAG_VIEWS}</Head>
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.days.map((entry) => (
          <TableRow key={entry.day}>
            <TableHead scope="row" className="font-normal text-foreground">
              {entry.day}
            </TableHead>
            <Num cell={entry.productViews} />
            <Num cell={entry.collectionViews} />
            <Num cell={entry.addToBag} />
            <Num cell={entry.bagViews} />
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ProductsTable({ view }: { view: ClientEventsView }) {
  if (view.products.length === 0) return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <Table>
      <TableCaption className="sr-only">{CLIENT_PRODUCTS_TITLE}</TableCaption>
      <TableHeader>
        <TableRow>
          <Head right={false}>{COL_ITEM}</Head>
          <Head>{COL_CLIENT_VIEWS}</Head>
          <Head>{COL_CLIENT_CLICKS_PAGE}</Head>
          <Head>{COL_CLIENT_CLICKS_CARD}</Head>
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.products.map((entry) => (
          <TableRow key={entry.id}>
            <TableHead scope="row" className="font-normal text-foreground">
              {entry.name}
            </TableHead>
            <Num cell={entry.views} />
            <Num cell={entry.clicksProductPage} />
            <Num cell={entry.clicksCard} />
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function CollectionsTable({ view }: { view: ClientEventsView }) {
  if (view.collections.length === 0)
    return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <Table>
      <TableCaption className="sr-only">{CLIENT_COLLECTIONS_TITLE}</TableCaption>
      <TableHeader>
        <TableRow>
          <Head right={false}>{COL_ITEM}</Head>
          <Head>{COL_CLIENT_VIEWS}</Head>
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.collections.map((entry) => (
          <TableRow key={entry.id}>
            <TableHead scope="row" className="font-normal text-foreground">
              {entry.name}
            </TableHead>
            <Num cell={entry.views} />
          </TableRow>
        ))}
      </TableBody>
    </Table>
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
        <div role="status" className="rounded-lg border border-destructive/50 p-3 text-sm">
          <p className="font-medium">{CLIENT_OFF_TITLE}</p>
          <p className="text-muted-foreground">{CLIENT_OFF_TEXT}</p>
        </div>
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
      <p className="text-sm text-muted-foreground">
        <strong>{CLIENT_TITLE}</strong> ({CLIENT_SAMPLE_LABEL}). {CLIENT_NOTE}
      </p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
      >
        {(report) => (
          <ClientContent report={report} products={products} collections={collections} />
        )}
      </ReportBody>
    </div>
  );
}
