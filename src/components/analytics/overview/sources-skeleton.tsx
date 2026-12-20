import {
  BlockSkeleton,
  CardSkeleton,
  StatusSkeleton,
  TableSkeleton,
  TextLinesSkeleton,
} from "@/components/shared/admin/skeletons";
import { REPORT_LOADING } from "@/lib/analytics/overview/analytics-texts";

const CLASS_BAR_ROWS = 4;
const DETAIL_ROWS = 5;
const DETAIL_COLUMNS = 3;

function ClassBarRow() {
  return (
    <div className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 py-1">
      <BlockSkeleton className="h-4 w-full" />
      <BlockSkeleton className="h-3 w-full" />
      <BlockSkeleton className="h-4 w-10" />
    </div>
  );
}

export function SourcesSkeleton() {
  return (
    <StatusSkeleton label={REPORT_LOADING}>
      <CardSkeleton>
        <TextLinesSkeleton lines={1} />
        <div>
          {Array.from({ length: CLASS_BAR_ROWS }, (_, index) => (
            <ClassBarRow key={index} />
          ))}
        </div>
        <BlockSkeleton className="h-11 w-full" />
        <BlockSkeleton className="h-3 w-3/4" />
      </CardSkeleton>
      <div className="grid gap-4 lg:grid-cols-2">
        <CardSkeleton className="min-w-0">
          <TableSkeleton rows={DETAIL_ROWS} columns={DETAIL_COLUMNS} />
        </CardSkeleton>
        <CardSkeleton className="min-w-0">
          <TableSkeleton rows={DETAIL_ROWS} columns={DETAIL_COLUMNS} />
        </CardSkeleton>
      </div>
    </StatusSkeleton>
  );
}
