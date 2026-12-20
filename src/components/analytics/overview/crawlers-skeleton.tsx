import {
  BlockSkeleton,
  CardSkeleton,
  StatusSkeleton,
  TableSkeleton,
  TextLinesSkeleton,
} from "@/components/shared/admin/skeletons";
import { REPORT_LOADING } from "@/lib/analytics/overview/analytics-texts";

const KIND_ROWS = 4;
const ITEM_ROWS = 5;
const ITEM_COLUMNS = 6;

function KindRow() {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3">
        <BlockSkeleton className="h-4 w-32" />
        <BlockSkeleton className="h-4 w-10" />
      </div>
      <BlockSkeleton className="h-4 w-full" />
      <div className="flex gap-4 pt-1">
        <BlockSkeleton className="h-3 w-16" />
        <BlockSkeleton className="h-3 w-16" />
        <BlockSkeleton className="h-3 w-16" />
      </div>
    </div>
  );
}

export function CrawlersSkeleton() {
  return (
    <StatusSkeleton label={REPORT_LOADING}>
      <CardSkeleton>
        <TextLinesSkeleton lines={1} />
        <div className="space-y-4">
          {Array.from({ length: KIND_ROWS }, (_, index) => (
            <KindRow key={index} />
          ))}
        </div>
        <BlockSkeleton className="h-3 w-3/4" />
        <BlockSkeleton className="h-11 w-full" />
      </CardSkeleton>
      <CardSkeleton>
        <TextLinesSkeleton lines={1} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BlockSkeleton className="h-11 w-56 max-w-full" />
          <BlockSkeleton className="h-11 w-48 max-w-full" />
        </div>
        <TableSkeleton rows={ITEM_ROWS} columns={ITEM_COLUMNS} />
      </CardSkeleton>
    </StatusSkeleton>
  );
}
