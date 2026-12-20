import {
  BlockSkeleton,
  CardSkeleton,
  KpiRowSkeleton,
  StatusSkeleton,
} from "@/components/shared/admin/skeletons";
import { REPORT_LOADING } from "@/lib/analytics/overview/analytics-texts";
import { funnelTotalOf } from "@/lib/analytics/overview/funnel-types";
import { rateKpisOf } from "./funnel-view";

const FUNNEL_STEP_ROWS = 3;
const KPI_COUNT = rateKpisOf(funnelTotalOf([])).length;

export function FunnelBodySkeleton() {
  return (
    <StatusSkeleton label={REPORT_LOADING}>
      <CardSkeleton>
        <KpiRowSkeleton items={KPI_COUNT} />
      </CardSkeleton>
      <CardSkeleton>
        <BlockSkeleton className="h-4 w-2/3" />
        <BlockSkeleton className="h-8 w-full" />
        {Array.from({ length: FUNNEL_STEP_ROWS }, (_, index) => (
          <BlockSkeleton key={index} className="h-9 w-full" />
        ))}
        <BlockSkeleton className="h-10 w-full" />
        <BlockSkeleton className="h-11 w-full" />
      </CardSkeleton>
      <BlockSkeleton className="h-4 w-2/3" />
    </StatusSkeleton>
  );
}
