import { SectionCard } from "@/components/shared/admin/section-card";
import {
  BlockSkeleton,
  CardSkeleton,
  StatusSkeleton,
  TableSkeleton,
  TextLinesSkeleton,
} from "@/components/shared/admin/skeletons";
import { STATE_LOADING_LABEL } from "@/lib/analytics/overview/states-texts";
import { ChartSkeleton } from "./chart-skeleton";

const PRODUCT_ROWS = 6;
const PRODUCT_COLUMNS = 4;
const COLLECTION_ROWS = 6;
const COLLECTION_COLUMNS = 2;

function ToolbarStub() {
  return (
    <div className="flex justify-end">
      <BlockSkeleton className="h-11 w-56 max-w-full" />
    </div>
  );
}

export function ClientEventsSkeleton() {
  return (
    <StatusSkeleton label={STATE_LOADING_LABEL}>
      <SectionCard>
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <BlockSkeleton className="size-10 rounded-full" />
            <div className="space-y-2">
              <BlockSkeleton className="h-10 w-24" />
              <BlockSkeleton className="h-4 w-48 max-w-full" />
            </div>
          </div>
          <div className="min-w-60 flex-1">
            <TextLinesSkeleton lines={3} />
          </div>
        </div>
      </SectionCard>
      <CardSkeleton>
        <BlockSkeleton className="h-4 w-1/3" />
        <ChartSkeleton />
        <BlockSkeleton className="h-11 w-full rounded-md" />
      </CardSkeleton>
      <div className="grid gap-4 lg:grid-cols-3">
        <CardSkeleton className="min-w-0 lg:col-span-2">
          <ToolbarStub />
          <TableSkeleton rows={PRODUCT_ROWS} columns={PRODUCT_COLUMNS} />
        </CardSkeleton>
        <CardSkeleton className="min-w-0">
          <ToolbarStub />
          <TableSkeleton rows={COLLECTION_ROWS} columns={COLLECTION_COLUMNS} />
        </CardSkeleton>
      </div>
      <BlockSkeleton className="h-3 w-2/3" />
    </StatusSkeleton>
  );
}
