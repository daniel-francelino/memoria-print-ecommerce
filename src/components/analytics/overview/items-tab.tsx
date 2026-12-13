import { useQuery } from "@tanstack/react-query";
import { SectionCard } from "@/components/shared/admin/section-card";
import { NO_VALUE } from "@/lib/analytics/overview/cells";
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
  ITEMS_TITLE,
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
import { ReportBody } from "./report-body";

function Flags({ item }: { item: ItemRow }) {
  if (item.flags.length === 0) return <>{NO_VALUE}</>;
  return (
    <ul className="space-y-1">
      {item.flags.map((flag) => (
        <li key={flag} title={FLAG_HINT[flag]} className="text-xs">
          {FLAG_LABEL[flag]}
        </li>
      ))}
    </ul>
  );
}

function ProductsTable({ rows }: { rows: ItemRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <Table>
      <TableCaption className="sr-only">{PRODUCTS_TITLE}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{COL_ITEM}</TableHead>
          <TableHead scope="col" className="text-right">
            {COL_VIEWS}
          </TableHead>
          <TableHead scope="col" className="text-right">
            {COL_BOT_VIEWS}
          </TableHead>
          <TableHead scope="col" className="text-right">
            {COL_BAG}
          </TableHead>
          <TableHead scope="col" className="text-right">
            {COL_BAG_RATE}
          </TableHead>
          <TableHead scope="col" className="text-right">
            {COL_STARTED}
          </TableHead>
          <TableHead scope="col" className="text-right">
            {COL_PAID}
          </TableHead>
          <TableHead scope="col">{COL_EXIT}</TableHead>
          <TableHead scope="col">{COL_FLAGS}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((item) => (
          <TableRow key={item.id}>
            <TableHead scope="row" className="font-normal text-foreground">
              {item.name}
            </TableHead>
            <TableCell className="text-right">{cellOf(item.humanRenders)}</TableCell>
            <TableCell className="text-right">{cellOf(item.botRenders)}</TableCell>
            <TableCell className="text-right">{cellOf(item.addToBag)}</TableCell>
            <TableCell className="text-right">{percentOfBps(item.bagBps)}</TableCell>
            <TableCell className="text-right">{cellOf(item.started)}</TableCell>
            <TableCell className="text-right">{cellOf(item.paid)}</TableCell>
            <TableCell>{item.exitStep ? STEP_LABEL[item.exitStep] : NO_VALUE}</TableCell>
            <TableCell>
              <Flags item={item} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function CollectionsTable({ rows }: { rows: ItemRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{EMPTY}</p>;
  return (
    <Table>
      <TableCaption className="sr-only">{COLLECTIONS_TITLE}</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{COL_ITEM}</TableHead>
          <TableHead scope="col" className="text-right">
            {COL_VIEWS}
          </TableHead>
          <TableHead scope="col" className="text-right">
            {COL_BOT_VIEWS}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((item) => (
          <TableRow key={item.id}>
            <TableHead scope="row" className="font-normal text-foreground">
              {item.name}
            </TableHead>
            <TableCell className="text-right">{cellOf(item.humanRenders)}</TableCell>
            <TableCell className="text-right">{cellOf(item.botRenders)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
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
    <SectionCard title={title}>
      <p className="mb-3 text-xs text-muted-foreground">{note}</p>
      {!hasEligible || rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{hasEligible ? EMPTY : RANKING_EMPTY}</p>
      ) : (
        <ol className="space-y-2 text-sm">
          {rows.map((item) => (
            <li key={item.id} className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">{item.name}</span>
              <span className="text-muted-foreground">
                {COL_VIEWS}: {cellOf(item.humanRenders)} · {COL_BAG}: {cellOf(item.addToBag)} ·{" "}
                {COL_PAID}: {cellOf(item.paid)}
                {item.exitStep ? ` · ${COL_EXIT}: ${STEP_LABEL[item.exitStep]}` : ""}
              </span>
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
        <p role="alert" className="text-sm text-destructive">
          {QUALITY_FLAG}
        </p>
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
        <p className="mb-3 text-xs text-muted-foreground">{EXIT_NOTE}</p>
        <ProductsTable rows={view.products} />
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
      <p className="text-sm text-muted-foreground">
        <strong>{ITEMS_TITLE}.</strong> {ITEMS_NOTE}
      </p>
      <ReportBody
        result={query.data}
        pending={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
      >
        {(report) => <ItemsContent report={report} />}
      </ReportBody>
    </div>
  );
}
