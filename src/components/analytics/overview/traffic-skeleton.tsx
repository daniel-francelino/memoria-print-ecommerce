import {
  BlockSkeleton,
  CardSkeleton,
  KpiRowSkeleton,
  StatusSkeleton,
} from "@/components/shared/admin/skeletons";
import { REPORT_LOADING } from "@/lib/analytics/overview/analytics-texts";
import { ChartSkeleton } from "./chart-skeleton";

export const TRAFFIC_SKELETON_KPIS = 4;
export const TRAFFIC_SKELETON_PAGE_ROWS = 5;

export function TrafficSkeleton() {
  return (
    <StatusSkeleton label={REPORT_LOADING}>
      <KpiRowSkeleton items={TRAFFIC_SKELETON_KPIS} />
      <CardSkeleton>
        <ChartSkeleton withHeader />
        <BlockSkeleton className="h-11 w-full" />
      </CardSkeleton>
      <CardSkeleton>
        <div className="flex justify-end">
          <BlockSkeleton className="h-11 w-32" />
        </div>
        {Array.from({ length: TRAFFIC_SKELETON_PAGE_ROWS }, (_, index) => (
          <BlockSkeleton key={index} className="h-7 w-full" />
        ))}
      </CardSkeleton>
    </StatusSkeleton>
  );
}
