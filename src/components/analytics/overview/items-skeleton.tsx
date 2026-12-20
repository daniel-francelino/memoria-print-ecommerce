import {
  BlockSkeleton,
  CardSkeleton,
  StatusSkeleton,
  TableSkeleton,
} from "@/components/shared/admin/skeletons";
import { STATE_LOADING_LABEL } from "@/lib/analytics/overview/states-texts";

const RANKING_ROWS = 4;
const TABLE_ROWS = 6;
const TABLE_COLUMNS = 6;

function RankingCardSkeleton() {
  return (
    <CardSkeleton className="min-w-0">
      <BlockSkeleton className="h-4 w-3/4" />
      <BlockSkeleton className="h-3 w-1/2" />
      <div className="space-y-3 pt-1">
        {Array.from({ length: RANKING_ROWS }, (_, index) => (
          <div key={index} className="space-y-1.5">
            <BlockSkeleton className="h-4 w-2/3" />
            <BlockSkeleton className="h-3 w-full" />
          </div>
        ))}
      </div>
    </CardSkeleton>
  );
}

export function ItemsSkeleton() {
  return (
    <StatusSkeleton label={STATE_LOADING_LABEL}>
      <div className="grid gap-4 lg:grid-cols-2">
        <RankingCardSkeleton />
        <RankingCardSkeleton />
      </div>
      <CardSkeleton>
        <BlockSkeleton className="h-4 w-1/2" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BlockSkeleton className="h-11 w-56 max-w-full" />
          <BlockSkeleton className="h-11 w-56 max-w-full" />
        </div>
        <TableSkeleton rows={TABLE_ROWS} columns={TABLE_COLUMNS} />
      </CardSkeleton>
      <BlockSkeleton className="h-3 w-2/3" />
    </StatusSkeleton>
  );
}
