import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PackageSearch, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { SectionCard } from "@/components/shared/admin/section-card";
import { WarningTip } from "@/components/shared/admin/warning-tip";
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
  EXIT_NOTE,
  FLAG_HINT,
  FLAG_LABEL,
  ITEMS_NOTE,
  PRODUCTS_TITLE,
  QUALITY_FLAG,
  REMOVED_ITEM,
  STEP_LABEL,
  WEAK_NOTE,
  WEAK_TITLE,
  WORKS_NOTE,
  WORKS_TITLE,
  countersSinceOf,
} from "@/lib/analytics/overview/analytics-texts";
import {
  ItemFlag,
  hasDataQualityFlag,
  itemsViewOf,
  rankingsOf,
  type ItemRow,
} from "@/lib/analytics/overview/derive";
import {
  COL_KEY_BAG,
  COL_KEY_BAG_RATE,
  COL_KEY_BOT_VIEWS,
  COL_KEY_EXIT,
  COL_KEY_FLAGS,
  COL_KEY_PAID,
  COL_KEY_STARTED,
  COL_KEY_VIEWS,
  ITEMS_BOT_ALERT_BODY,
  ITEMS_BOT_ALERT_LINK,
  ITEMS_BOT_ALERT_TITLE,
  ITEMS_COLLECTIONS_EMPTY_TEXT,
  ITEMS_COLLECTIONS_EMPTY_TITLE,
  ITEMS_NO_VOLUME_TITLE,
  ITEMS_PRODUCTS_EMPTY_TEXT,
  ITEMS_PRODUCTS_EMPTY_TITLE,
  ITEMS_PRODUCT_COUNT_LABEL,
  ITEMS_RANKING_EMPTY_TEXT,
  ITEMS_RANKING_EMPTY_TITLE,
  ITEMS_SEARCH_COLLECTIONS,
  ITEMS_SEARCH_PRODUCTS,
  ITEMS_TAB_COLLECTIONS,
  ITEMS_TAB_PRODUCTS,
  ITEMS_TABLE_SUBTITLE,
  ITEMS_WEAK_EMPTY,
  ITEMS_WEAK_SUBTITLE,
  ITEMS_WORKS_EMPTY,
  ITEMS_WORKS_SUBTITLE,
} from "@/lib/analytics/overview/items-texts";
import { ReportEmptyCause } from "@/lib/analytics/overview/states-texts";
import { getItemsReport } from "@/lib/analytics/overview/traffic.functions";
import type { AnalyticsPeriodDays, ItemsReport } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { cellOf } from "@/components/analytics/overview/format";
import { CHART_OUTLINE, patternCssOf, seriesStyleOf } from "./chart-colors";
import { HiddenColumns } from "./hidden-columns";
import { bagRateTextOf, botDominatesOf, progressTextOf, rankingProgressOf } from "./items-logic";
import { ItemsSkeleton } from "./items-skeleton";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import { TableToolbar } from "./table-toolbar";
import { filterRows, limitRows, resolveColumns, type ToolbarColumn } from "./table-logic";

const ROW_LIMIT = 10;
const TAB_PRODUCTS = "products";
const TAB_COLLECTIONS = "collections";

type ItemColumn = ToolbarColumn<ItemRow> & Pick<ReportColumn<ItemRow>, "end" | "cell">;

function Flags({ item }: { item: ItemRow }) {
  if (item.flags.length === 0) return <>{NO_VALUE}</>;
  return (
    <span className="inline-flex items-center gap-1">
      {item.flags.map((flag) => (
        <WarningTip
          key={flag}
          label={`${FLAG_LABEL[flag]}. ${FLAG_HINT[flag]}`}
          tone={flag === ItemFlag.PaidAboveStarted ? "error" : "warning"}
        />
      ))}
    </span>
  );
}

const nameColumn: ItemColumn = {
  key: "name",
  header: COL_ITEM,
  valueOf: () => 1,
  cell: (item) => item.name,
};

const PRODUCT_COLUMNS: readonly ItemColumn[] = [
  nameColumn,
  {
    key: COL_KEY_VIEWS,
    header: COL_VIEWS,
    end: true,
    valueOf: (item) => item.humanRenders,
    cell: (item) => cellOf(item.humanRenders),
  },
  {
    key: COL_KEY_BOT_VIEWS,
    header: COL_BOT_VIEWS,
    end: true,
    valueOf: (item) => item.botRenders,
    cell: (item) => cellOf(item.botRenders),
  },
  {
    key: COL_KEY_BAG,
    header: COL_BAG,
    end: true,
    valueOf: (item) => item.addToBag,
    cell: (item) => cellOf(item.addToBag),
  },
  {
    key: COL_KEY_BAG_RATE,
    header: COL_BAG_RATE,
    end: true,
    valueOf: (item) => item.addToBag,
    cell: bagRateTextOf,
  },
  {
    key: COL_KEY_STARTED,
    header: COL_STARTED,
    end: true,
    valueOf: (item) => item.started,
    cell: (item) => cellOf(item.started),
  },
  {
    key: COL_KEY_PAID,
    header: COL_PAID,
    end: true,
    valueOf: (item) => item.paid,
    cell: (item) => cellOf(item.paid),
  },
  {
    key: COL_KEY_EXIT,
    header: COL_EXIT,
    hideWhenEmpty: true,
    valueOf: (item) => (item.exitStep ? 1 : 0),
    cell: (item) => (item.exitStep ? STEP_LABEL[item.exitStep] : NO_VALUE),
  },
  {
    key: COL_KEY_FLAGS,
    header: COL_FLAGS,
    valueOf: (item) => item.flags.length,
    cell: (item) => <Flags item={item} />,
  },
];

const COLLECTION_COLUMNS: readonly ItemColumn[] = [
  nameColumn,
  PRODUCT_COLUMNS[1] as ItemColumn,
  PRODUCT_COLUMNS[2] as ItemColumn,
];

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-1">
      <dt className="text-muted-foreground">{label}:</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function RankingEmpty({
  icon,
  text,
  progress,
}: {
  icon: LucideIcon;
  text: string;
  progress?: ReactNode;
}) {
  return (
    <ReportEmpty
      variant="compact"
      icon={icon}
      title={ITEMS_NO_VOLUME_TITLE}
      description={text}
      action={progress}
    />
  );
}

function TopProgress({ rows }: { rows: ItemRow[] }) {
  const progress = rankingProgressOf(rows);
  const text = progressTextOf(progress);
  return (
    <div className="w-full max-w-xs">
      <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
        <span>{ITEMS_PRODUCT_COUNT_LABEL}</span>
        <span className="font-semibold text-foreground">{text}</span>
      </div>
      {progress.masked ? null : (
        <div
          role="progressbar"
          aria-label={ITEMS_PRODUCT_COUNT_LABEL}
          aria-valuemin={0}
          aria-valuemax={progress.max}
          aria-valuenow={progress.value}
          aria-valuetext={text}
          className="h-2 overflow-hidden rounded bg-areia-escura/60"
        >
          <div
            className="h-full rounded border"
            style={{
              ...patternCssOf(seriesStyleOf(0)),
              borderColor: CHART_OUTLINE,
              width: `${(progress.value / progress.max) * 100}%`,
              borderWidth: progress.value === 0 ? 0 : undefined,
            }}
          />
        </div>
      )}
    </div>
  );
}

function Ranking({
  title,
  subtitle,
  note,
  rows,
  icon,
  hasEligible,
  emptyText,
  progress,
}: {
  title: string;
  subtitle: string;
  note: string;
  rows: ItemRow[];
  icon: LucideIcon;
  hasEligible: boolean;
  emptyText: string;
  progress?: ReactNode;
}) {
  return (
    <SectionCard title={title} className="min-w-0">
      <p className="text-sm text-muted-foreground">{subtitle}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
      {!hasEligible ? (
        <RankingEmpty icon={icon} text={emptyText} progress={progress} />
      ) : rows.length === 0 ? (
        <ReportEmpty
          variant="compact"
          icon={icon}
          title={ITEMS_RANKING_EMPTY_TITLE}
          description={ITEMS_RANKING_EMPTY_TEXT}
        />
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

function ItemsTable({ products, collections }: { products: ItemRow[]; collections: ItemRow[] }) {
  const [tab, setTab] = useState(TAB_PRODUCTS);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const isProducts = tab === TAB_PRODUCTS;
  const source = isProducts ? products : collections;
  const columns = isProducts ? PRODUCT_COLUMNS : COLLECTION_COLUMNS;
  const resolved = useMemo(
    () => resolveColumns(source, columns, revealed),
    [source, columns, revealed],
  );
  const visibleColumns = columns.filter((column) =>
    resolved.visible.some((item) => item.key === column.key),
  );
  const filtered = useMemo(() => filterRows(source, query, (item) => item.name), [source, query]);
  const rows = limitRows(filtered, ROW_LIMIT, showAll);
  const tabs = [
    { value: TAB_PRODUCTS, label: ITEMS_TAB_PRODUCTS, count: products.length },
    { value: TAB_COLLECTIONS, label: ITEMS_TAB_COLLECTIONS, count: collections.length },
  ];
  const title = isProducts ? PRODUCTS_TITLE : COLLECTIONS_TITLE;
  return (
    <SectionCard title={title}>
      <p className="text-sm text-muted-foreground">{ITEMS_TABLE_SUBTITLE}</p>
      <TableToolbar
        tabs={tabs}
        activeTab={tab}
        onTabChange={(value) => {
          setTab(value);
          setShowAll(false);
        }}
        query={query}
        onQueryChange={setQuery}
        searchLabel={isProducts ? ITEMS_SEARCH_PRODUCTS : ITEMS_SEARCH_COLLECTIONS}
        total={filtered.length}
        limit={ROW_LIMIT}
        showAll={showAll}
        onShowAllChange={setShowAll}
      />
      {source.length === 0 ? (
        <ReportEmpty
          variant="compact"
          icon={PackageSearch}
          title={isProducts ? ITEMS_PRODUCTS_EMPTY_TITLE : ITEMS_COLLECTIONS_EMPTY_TITLE}
          description={isProducts ? ITEMS_PRODUCTS_EMPTY_TEXT : ITEMS_COLLECTIONS_EMPTY_TEXT}
        />
      ) : filtered.length === 0 ? (
        <ReportEmpty variant="compact" cause={ReportEmptyCause.Filtered} />
      ) : (
        <ReportTable
          caption={title}
          columns={visibleColumns}
          rows={rows}
          rowKey={(item) => item.id}
          scrollHint
        />
      )}
      <HiddenColumns
        headers={resolved.hidden}
        onShow={(key) => setRevealed((current) => new Set(current).add(key))}
      />
      {isProducts ? <p className="text-xs text-muted-foreground">{EXIT_NOTE}</p> : null}
    </SectionCard>
  );
}

function ItemsContent({ report, days }: { report: ItemsReport; days: AnalyticsPeriodDays }) {
  const view = itemsViewOf(report, REMOVED_ITEM);
  const rankings = rankingsOf(view.products);
  return (
    <div className="space-y-4">
      {hasDataQualityFlag(view.products) ? (
        <AlertBanner variant="error">{QUALITY_FLAG}</AlertBanner>
      ) : null}
      {botDominatesOf(view.products) ? (
        <AlertBanner
          variant="warning"
          title={ITEMS_BOT_ALERT_TITLE}
          action={
            <Link
              to="/admin/analytics/crawlers"
              search={{ days }}
              className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
            >
              {ITEMS_BOT_ALERT_LINK}
            </Link>
          }
        >
          {ITEMS_BOT_ALERT_BODY}
        </AlertBanner>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Ranking
          title={WORKS_TITLE}
          subtitle={ITEMS_WORKS_SUBTITLE}
          note={WORKS_NOTE}
          rows={rankings.works}
          icon={TrendingUp}
          hasEligible={rankings.hasEligible}
          emptyText={ITEMS_WORKS_EMPTY}
          progress={<TopProgress rows={view.products} />}
        />
        <Ranking
          title={WEAK_TITLE}
          subtitle={ITEMS_WEAK_SUBTITLE}
          note={WEAK_NOTE}
          rows={rankings.weak}
          icon={TrendingDown}
          hasEligible={rankings.hasEligible}
          emptyText={ITEMS_WEAK_EMPTY}
        />
      </div>
      <ItemsTable products={view.products} collections={view.collections} />
      <p className="text-xs text-muted-foreground">
        {ITEMS_NOTE} {countersSinceOf(report.counters_since)}
      </p>
    </div>
  );
}

export function ItemsTab({ days }: { days: AnalyticsPeriodDays }) {
  const query = useQuery({
    queryKey: [QueryKey.ShopItems, days],
    queryFn: () => getItemsReport({ data: { days } }),
  });
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      fetching={query.isFetching}
      failed={query.isError}
      onRetry={() => void query.refetch()}
      skeleton={<ItemsSkeleton />}
    >
      {(report) => <ItemsContent report={report} days={days} />}
    </ReportBody>
  );
}
