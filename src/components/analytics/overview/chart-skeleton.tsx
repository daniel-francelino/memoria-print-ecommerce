import { BlockSkeleton, StatusSkeleton } from "@/components/shared/admin/skeletons";
import { cn } from "@/lib/shared/utils";
import { CHART_LOADING_LABEL } from "@/lib/analytics/overview/chart-texts";

const BAR_HEIGHTS = [
  "h-1/3",
  "h-2/3",
  "h-1/2",
  "h-5/6",
  "h-2/5",
  "h-3/4",
  "h-1/2",
  "h-2/3",
] as const;

function ChartBars({
  className,
  withHeader,
}: {
  className?: string | undefined;
  withHeader: boolean;
}) {
  return (
    <div className={cn("space-y-3", className)}>
      {withHeader ? (
        <div className="flex items-center justify-between gap-3">
          <BlockSkeleton className="h-5 w-32" />
          <BlockSkeleton className="h-8 w-28" />
        </div>
      ) : null}
      <div className="flex h-64 items-end gap-2">
        {BAR_HEIGHTS.map((height, index) => (
          <BlockSkeleton key={index} className={`w-full ${height}`} />
        ))}
      </div>
    </div>
  );
}

export function ChartSkeleton({
  className,
  standalone = false,
  withHeader = false,
}: {
  className?: string | undefined;
  standalone?: boolean;
  withHeader?: boolean;
}) {
  if (!standalone) return <ChartBars className={className} withHeader={withHeader} />;
  return (
    <StatusSkeleton label={CHART_LOADING_LABEL} className={cn(className)}>
      <ChartBars withHeader={withHeader} />
    </StatusSkeleton>
  );
}
