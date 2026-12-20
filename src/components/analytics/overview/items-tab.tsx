import { useId, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  Box,
  PackageSearch,
  Search,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { Input } from "@/components/shared/ui/input";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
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
  WEAK_NOTE,
  WORKS_NOTE,
  FLAG_HINT,
  FLAG_LABEL,
  PRODUCTS_TITLE,
  QUALITY_FLAG,
  REMOVED_ITEM,
  STEP_LABEL,
  WEAK_TITLE,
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
  ITEMS_NOTE_SHORT,
  ITEMS_ROW_COUNT_LABEL,
  ITEMS_SHORT_BAG_RATE,
  ITEMS_SHORT_BOT_VIEWS,
  ITEMS_SHORT_FLAGS,
  ITEMS_SHORT_VIEWS,
  itemsBotAlertBodyOf,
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
import { cellOf, decimalOf, fullDateOf } from "@/components/analytics/overview/format";
import { CellText } from "./count-cell";
import { DashedEmpty } from "./dashed-empty";
import { InfoTip } from "./info-tip";
import { OverviewColor } from "./overview-colors";
import {
  CardHeading,
  NoticeStrip,
  STRIP_LINK_CLASS,
  SegmentedControl,
  StripTone,
} from "./overview-parts";
import { HiddenColumns } from "./hidden-columns";
import { bagRateTextOf, botDominatesOf, progressTextOf, rankingProgressOf } from "./items-logic";
import { ItemsSkeleton } from "./items-skeleton";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { ReportTable, type ReportColumn } from "./report-table";
import { filterRows, limitRows, resolveColumns, type ToolbarColumn } from "./table-logic";
import { TOOLBAR_SHOW_LESS, toolbarShowAllLabel } from "@/lib/analytics/overview/chart-texts";

const ROW_LIMIT = 10;
const TAB_PRODUCTS = "products";
const TAB_COLLECTIONS = "collections";

type ItemColumn = ToolbarColumn<ItemRow> &
  Pick<ReportColumn<ItemRow>, "end" | "cell"> & { short?: string; hint?: string };

function Flags({ item }: { item: ItemRow }) {
  if (item.flags.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1">
      {item.flags.map((flag) => (
        <WarningTip
          key={flag}
          className={flag === ItemFlag.PaidAboveStarted ? "" : "text-argila"}
          label={`${FLAG_LABEL[flag]}. ${FLAG_HINT[flag]}`}
          tone={flag === ItemFlag.PaidAboveStarted ? "error" : "warning"}
        />
      ))}
    </span>
  );
}

const countCell = (value: number) => <CellText text={cellOf(value)} />;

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
    short: ITEMS_SHORT_VIEWS,
    end: true,
    valueOf: (item) => item.humanRenders,
    cell: (item) => countCell(item.humanRenders),
  },
  {
    key: COL_KEY_BOT_VIEWS,
    header: COL_BOT_VIEWS,
    short: ITEMS_SHORT_BOT_VIEWS,
    end: true,
    valueOf: (item) => item.botRenders,
    cell: (item) => countCell(item.botRenders),
  },
  {
    key: COL_KEY_BAG,
    header: COL_BAG,
    end: true,
    valueOf: (item) => item.addToBag,
    cell: (item) => countCell(item.addToBag),
  },
  {
    key: COL_KEY_BAG_RATE,
    header: COL_BAG_RATE,
    short: ITEMS_SHORT_BAG_RATE,
    end: true,
    valueOf: (item) => item.addToBag,
    cell: bagRateTextOf,
  },
  {
    key: COL_KEY_STARTED,
    header: COL_STARTED,
    end: true,
    valueOf: (item) => item.started,
    cell: (item) => countCell(item.started),
  },
  {
    key: COL_KEY_PAID,
    header: COL_PAID,
    end: true,
    valueOf: (item) => item.paid,
    cell: (item) => countCell(item.paid),
  },
  {
    key: COL_KEY_EXIT,
    header: COL_EXIT,
    hint: EXIT_NOTE,
    hideWhenEmpty: true,
    valueOf: (item) => (item.exitStep ? 1 : 0),
    cell: (item) => (item.exitStep ? STEP_LABEL[item.exitStep] : NO_VALUE),
  },
  {
    key: COL_KEY_FLAGS,
    header: COL_FLAGS,
    short: ITEMS_SHORT_FLAGS,
    valueOf: (item) => item.flags.length,
    cell: (item) => <Flags item={item} />,
  },
];

const COLLECTION_COLUMNS: readonly ItemColumn[] = [
  nameColumn,
  PRODUCT_COLUMNS[1] as ItemColumn,
  PRODUCT_COLUMNS[2] as ItemColumn,
];

const reportColumnOf = (column: ItemColumn): ReportColumn<ItemRow> => ({
  header: column.short ?? column.header,
  title: column.hint ?? column.header,
  ...(column.end ? { end: true } : {}),
  cell: column.cell,
});

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-1">
      <dt className="text-muted-foreground">{label}:</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function TopProgress({ rows }: { rows: ItemRow[] }) {
  const progress = rankingProgressOf(rows);
  const text = progressTextOf(progress);
  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs text-muted-foreground">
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
          className="h-2 overflow-hidden rounded-full bg-areia-escura"
        >
          <div
            className="h-full rounded-full"
            style={{
              backgroundColor: OverviewColor.Bot,
              width: `${(progress.value / progress.max) * 100}%`,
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
    <SectionCard padding="lg" className="min-w-0 flex-[1_1_420px]">
      <CardHeading
        icon={icon}
        title={
          <>
            {title} <InfoTip label={note} />
          </>
        }
        description={subtitle}
      />
      <div className="mt-4">
        {!hasEligible ? (
          <DashedEmpty icon={icon} title={ITEMS_NO_VOLUME_TITLE} description={emptyText}>
            {progress}
          </DashedEmpty>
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
      </div>
    </SectionCard>
  );
}

function ItemsTable({ products, collections }: { products: ItemRow[]; collections: ItemRow[] }) {
  const [tab, setTab] = useState(TAB_PRODUCTS);
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const searchId = useId();
  const isProducts = tab === TAB_PRODUCTS;
  const source = isProducts ? products : collections;
  const columns = isProducts ? PRODUCT_COLUMNS : COLLECTION_COLUMNS;
  const resolved = useMemo(
    () => resolveColumns(source, columns, revealed),
    [source, columns, revealed],
  );
  const visibleColumns = columns
    .filter((column) => resolved.visible.some((item) => item.key === column.key))
    .map(reportColumnOf);
  const filtered = useMemo(() => filterRows(source, query, (item) => item.name), [source, query]);
  const rows = limitRows(filtered, ROW_LIMIT, showAll);
  const tabs = [
    { value: TAB_PRODUCTS, label: `${ITEMS_TAB_PRODUCTS} (${products.length})` },
    { value: TAB_COLLECTIONS, label: `${ITEMS_TAB_COLLECTIONS} (${collections.length})` },
  ];
  const title = isProducts ? PRODUCTS_TITLE : COLLECTIONS_TITLE;
  const searchLabel = isProducts ? ITEMS_SEARCH_PRODUCTS : ITEMS_SEARCH_COLLECTIONS;
  return (
    <SectionCard padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardHeading icon={Box} title={title} description={ITEMS_TABLE_SUBTITLE} />
        <SegmentedControl
          tabs
          label={ITEMS_ROW_COUNT_LABEL}
          options={tabs}
          value={tab}
          onChange={(value) => {
            setTab(value);
            setShowAll(false);
          }}
        />
      </div>
      <div className="relative mt-4 sm:max-w-xs">
        <label htmlFor={searchId} className="sr-only">
          {searchLabel}
        </label>
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={searchId}
          type="search"
          value={query}
          placeholder={searchLabel}
          className="h-11 rounded-xl border-border bg-card pl-9"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="mt-4">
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
            fit
            caption={title}
            columns={visibleColumns}
            rows={rows}
            rowKey={(item) => item.id}
            scrollHint
          />
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <HiddenColumns
          headers={resolved.hidden}
          onShow={(key) => setRevealed((current) => new Set(current).add(key))}
        />
        {filtered.length > ROW_LIMIT ? (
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
    </SectionCard>
  );
}

function ItemsContent({ report, days }: { report: ItemsReport; days: AnalyticsPeriodDays }) {
  const view = itemsViewOf(report, REMOVED_ITEM);
  const rankings = rankingsOf(view.products);
  const humanItems = view.products.filter((item) => item.humanRenders > 0).length;
  return (
    <div className="space-y-4">
      {hasDataQualityFlag(view.products) ? (
        <AlertBanner variant="error">{QUALITY_FLAG}</AlertBanner>
      ) : null}
      {botDominatesOf(view.products) ? (
        <NoticeStrip
          tone={StripTone.Warning}
          action={
            <Link to="/admin/analytics/crawlers" search={{ days }} className={STRIP_LINK_CLASS}>
              {ITEMS_BOT_ALERT_LINK}
            </Link>
          }
        >
          <strong className="font-semibold">{ITEMS_BOT_ALERT_TITLE}</strong>{" "}
          {itemsBotAlertBodyOf(decimalOf(humanItems))}
        </NoticeStrip>
      ) : null}
      <div className="flex flex-wrap items-start gap-4">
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
        {ITEMS_NOTE_SHORT}{" "}
        {countersSinceOf(report.counters_since === null ? null : fullDateOf(report.counters_since))}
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
