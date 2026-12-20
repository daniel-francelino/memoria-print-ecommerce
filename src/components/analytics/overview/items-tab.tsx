import { useQuery } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { SectionCard } from "@/components/shared/admin/section-card";
import { NO_VALUE } from "@/lib/analytics/overview/cells";
import {
  COLLECTIONS_TITLE,
  COL_BAG,
  COL_BAG_RATE,
  COL_BOT_VIEWS,
  COL_EXIT,
  COL_FLAGS,
  COL_ITEM,
  COL_PAID,
  COL_STARTED,
  COL_VIEWS,
  EMPTY,
  EXIT_NOTE,
  FLAG_HINT,
  FLAG_LABEL,
  ITEMS_NOTE,
  PRODUCTS_TITLE,
  QUALITY_FLAG,
  RANKING_EMPTY,
  REMOVED_ITEM,
  STEP_LABEL,
  WEAK_NOTE,
  WEAK_TITLE,
  WORKS_NOTE,
  WORKS_TITLE,
  countersSinceOf,
} from "@/lib/analytics/overview/analytics-texts";
import {
  hasDataQualityFlag,
  itemsViewOf,
  rankingsOf,
  type ItemRow,
} from "@/lib/analytics/overview/derive";
import { getItemsReport } from "@/lib/analytics/overview/traffic.functions";
import type { ItemsReport } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf, percentOfBps } from "@/components/analytics/overview/format";
import { InlineEmpty } from "./inline-empty";
import { ReportBody } from "./report-body";
import { ReportTable, type ReportColumn } from "./report-table";
import { ItemsSkeleton } from "./report-skeletons";

function Flags({ item }: { item: ItemRow }) {
  if (item.flags.length === 0) return <>{NO_VALUE}</>;
  return (
    <ul className="space-y-1">
      {item.flags.map((flag) => (
        <li key={flag} className="flex max-w-64 items-start gap-1.5 text-xs whitespace-normal">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden />
          <span>
            <span className="font-medium">{FLAG_LABEL[flag]}.</span> {FLAG_HINT[flag]}
          </span>
        </li>
      ))}
    </ul>
  );
}

const PRODUCT_COLUMNS: readonly ReportColumn<ItemRow>[] = [
  { header: COL_ITEM, cell: (item) => item.name },
  { header: COL_VIEWS, end: true, cell: (item) => cellOf(item.humanRenders) },
  { header: COL_BOT_VIEWS, end: true, cell: (item) => cellOf(item.botRenders) },
  { header: COL_BAG, end: true, cell: (item) => cellOf(item.addToBag) },
  { header: COL_BAG_RATE, end: true, cell: (item) => percentOfBps(item.bagBps) },
  { header: COL_STARTED, end: true, cell: (item) => cellOf(item.started) },
  { header: COL_PAID, end: true, cell: (item) => cellOf(item.paid) },
  { header: COL_EXIT, cell: (item) => (item.exitStep ? STEP_LABEL[item.exitStep] : NO_VALUE) },
  { header: COL_FLAGS, cell: (item) => <Flags item={item} /> },
];

const COLLECTION_COLUMNS: readonly ReportColumn<ItemRow>[] = [
  { header: COL_ITEM, cell: (item) => item.name },
  { header: COL_VIEWS, end: true, cell: (item) => cellOf(item.humanRenders) },
  { header: COL_BOT_VIEWS, end: true, cell: (item) => cellOf(item.botRenders) },
];

function ProductsTable({ rows }: { rows: ItemRow[] }) {
  if (rows.length === 0) return <InlineEmpty text={EMPTY} />;
  return (
    <ReportTable
      caption={PRODUCTS_TITLE}
      columns={PRODUCT_COLUMNS}
      rows={rows}
      rowKey={(item) => item.id}
      scrollHint
    />
  );
}

function CollectionsTable({ rows }: { rows: ItemRow[] }) {
  if (rows.length === 0) return <InlineEmpty text={EMPTY} />;
  return (
    <ReportTable
      caption={COLLECTIONS_TITLE}
      columns={COLLECTION_COLUMNS}
      rows={rows}
      rowKey={(item) => item.id}
    />
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-1">
      <dt className="text-muted-foreground">{label}:</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function Ranking({
  title,
  note,
  rows,
  hasEligible,
}: {
  title: string;
  note: string;
  rows: ItemRow[];
  hasEligible: boolean;
}) {
  return (
    <SectionCard title={title} className="min-w-0">
      <p className="mb-3 text-xs text-muted-foreground">{note}</p>
      {!hasEligible || rows.length === 0 ? (
        <InlineEmpty text={hasEligible ? EMPTY : RANKING_EMPTY} />
      ) : (
        <ol className="space-y-3 text-sm">
          {rows.map((item) => (
            <li key={item.id} className="space-y-1">
              <p className="font-medium">{item.name}</p>
              <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <Metric label={COL_VIEWS} value={cellOf(item.humanRenders)} />
                <Metric label={COL_BAG} value={cellOf(item.addToBag)} />
                <Metric label={COL_PAID} value={cellOf(item.paid)} />
                {item.exitStep ? (
                  <Metric label={COL_EXIT} value={STEP_LABEL[item.exitStep]} />
                ) : null}
              </dl>
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  );
}

function ItemsContent({ report }: { report: ItemsReport }) {
  const view = itemsViewOf(report, REMOVED_ITEM);
  const rankings = rankingsOf(view.products);
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">{countersSinceOf(report.counters_since)}</p>
      {hasDataQualityFlag(view.products) ? (
        <AlertBanner variant="error">{QUALITY_FLAG}</AlertBanner>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Ranking
          title={WORKS_TITLE}
          note={WORKS_NOTE}
          rows={rankings.works}
          hasEligible={rankings.hasEligible}
        />
        <Ranking
          title={WEAK_TITLE}
          note={WEAK_NOTE}
          rows={rankings.weak}
          hasEligible={rankings.hasEligible}
        />
      </div>
      <SectionCard title={PRODUCTS_TITLE}>
        <ProductsTable rows={view.products} />
        <p className="mt-3 text-xs text-muted-foreground">{EXIT_NOTE}</p>
      </SectionCard>
      <SectionCard title={COLLECTIONS_TITLE}>
        <CollectionsTable rows={view.collections} />
      </SectionCard>
    </div>
  );
}

export function ItemsTab({ days }: { days: number }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopItems, days],
    queryFn: () => getItemsReport({ data: { days } }),
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{ITEMS_NOTE}</p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
        skeleton={<ItemsSkeleton />}
      >
        {(report) => <ItemsContent report={report} />}
      </ReportBody>
    </div>
  );
}
