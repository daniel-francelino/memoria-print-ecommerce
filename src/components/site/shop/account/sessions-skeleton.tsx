import { shopSkeletonClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";

const BAR_CLASS = "h-4";
const LINE_CLASS = "h-5";
const SESSION_ROWS = 2;
const ACTIVITY_ROWS = 3;

function Bar({ className }: { className: string }) {
  return <div className={cn(shopSkeletonClass, className)} />;
}

function SessionRowSkeleton() {
  return (
    <div className="flex flex-col gap-3 border-b border-borda py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <Bar className="size-10 shrink-0 rounded-full" />
        <div className="flex flex-col gap-1">
          <Bar className="h-7 w-40" />
          <Bar className={cn(LINE_CLASS, "w-56 max-w-full")} />
          <Bar className={cn(LINE_CLASS, "w-44 max-w-full")} />
          <Bar className={cn(LINE_CLASS, "w-32 max-w-full")} />
        </div>
      </div>
      <Bar className="h-11 w-full rounded-full sm:w-40" />
    </div>
  );
}

function ActivityRowSkeleton() {
  return (
    <div className="flex items-start gap-3 border-b border-borda py-3 last:border-b-0">
      <Bar className="mt-0.5 size-5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
        <Bar className={cn(BAR_CLASS, "w-48 max-w-full")} />
        <Bar className={cn(BAR_CLASS, "w-12")} />
      </div>
    </div>
  );
}

export function SessionsListSkeleton() {
  const texts = useShopTexts();
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{texts.state.loading}</span>
      <div aria-hidden="true" className="flex flex-col">
        {Array.from({ length: SESSION_ROWS }, (_, index) => (
          <SessionRowSkeleton key={index} />
        ))}
        <Bar className="h-11 w-full rounded-full sm:w-48" />
      </div>
    </div>
  );
}

export function ActivityListSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col">
      {Array.from({ length: ACTIVITY_ROWS }, (_, index) => (
        <ActivityRowSkeleton key={index} />
      ))}
    </div>
  );
}
