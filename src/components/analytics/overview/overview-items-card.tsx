import { useQuery } from "@tanstack/react-query";
import { Package } from "lucide-react";
import { cellOf } from "@/components/analytics/overview/format";
import {
  REMOVED_ITEM,
  TAB_ITEMS,
  overviewItemHintOf,
} from "@/lib/analytics/overview/analytics-texts";
import { itemsViewOf, rankingsOf } from "@/lib/analytics/overview/derive";
import {
  OVERVIEW_ITEMS_DESCRIPTION,
  OVERVIEW_ITEMS_EMPTY,
  OVERVIEW_ITEMS_EMPTY_BODY,
  OVERVIEW_ITEMS_TOP_LABEL,
} from "@/lib/analytics/overview/overview-texts";
import { getItemsReport } from "@/lib/analytics/overview/traffic.functions";
import type { AnalyticsPeriodDays } from "@/lib/analytics/overview/traffic-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { CHART_OUTLINE, patternCssOf, seriesStyleOf } from "./chart-colors";
import { progressTextOf, rankingProgressOf } from "./items-logic";
import { CardBody } from "./overview-card-body";
import { OverviewCard } from "./overview-cards";
import { OverviewItemsSkeleton } from "./overview-skeleton";
import { ReportEmpty } from "./report-empty";

const useItems = (days: AnalyticsPeriodDays) =>
  useQuery({
    queryKey: [QueryKey.ShopItems, days],
    queryFn: () => getItemsReport({ data: { days } }),
  });

function TopProgress({ rows }: { rows: Parameters<typeof rankingProgressOf>[0] }) {
  const progress = rankingProgressOf(rows);
  const text = progressTextOf(progress);
  return (
    <div className="w-full max-w-xs">
      <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
        <span>{OVERVIEW_ITEMS_TOP_LABEL}</span>
        <span className="font-semibold text-foreground">{text}</span>
      </div>
      {progress.masked ? null : (
        <div
          role="progressbar"
          aria-label={OVERVIEW_ITEMS_TOP_LABEL}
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

export function ItemsCard({ days }: { days: AnalyticsPeriodDays }) {
  const query = useItems(days);
  return (
    <OverviewCard
      title={TAB_ITEMS}
      description={OVERVIEW_ITEMS_DESCRIPTION}
      icon={Package}
      to="/admin/analytics/items"
      days={days}
    >
      <CardBody
        query={query}
        icon={Package}
        emptyCopy={{ title: OVERVIEW_ITEMS_EMPTY, description: OVERVIEW_ITEMS_EMPTY_BODY }}
        skeleton={<OverviewItemsSkeleton title={TAB_ITEMS} />}
        isEmpty={() => false}
      >
        {(report) => {
          const products = itemsViewOf(report, REMOVED_ITEM).products;
          const top = rankingsOf(products).works[0];
          if (top) {
            return (
              <div className="space-y-1">
                <p className="font-medium">{top.name}</p>
                <p className="text-sm text-muted-foreground">
                  {overviewItemHintOf(cellOf(top.paid), cellOf(top.addToBag))}
                </p>
              </div>
            );
          }
          return (
            <ReportEmpty
              variant="compact"
              icon={Package}
              title={OVERVIEW_ITEMS_EMPTY}
              description={OVERVIEW_ITEMS_EMPTY_BODY}
              action={<TopProgress rows={products} />}
            />
          );
        }}
      </CardBody>
    </OverviewCard>
  );
}
