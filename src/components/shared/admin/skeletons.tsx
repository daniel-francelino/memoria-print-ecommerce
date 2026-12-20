import type { ReactNode } from "react";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { cn } from "@/lib/shared/utils";

export function ListSkeleton({ rows = 5, height = "h-24" }: { rows?: number; height?: string }) {
  return (
    <div className="space-y-3" role="status" aria-label="Carregando">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className={`${height} w-full rounded-2xl`} />
      ))}
    </div>
  );
}

export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <div className="space-y-5" role="status" aria-label="Carregando">
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-10 w-full rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-6" role="status" aria-label="Carregando">
      <div className="space-y-2">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <ListSkeleton rows={rows} />
    </div>
  );
}

const DEFAULT_LABEL = "Carregando";
const ROW_HEIGHT = "h-10";

export function BlockSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn("motion-reduce:animate-none", className)} />;
}

export function StatusSkeleton({
  label = DEFAULT_LABEL,
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className={cn("space-y-4", className)}>
      {children}
    </div>
  );
}

export function CardSkeleton({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <SectionCard className={cn("space-y-3", className)}>
      <div className="flex items-center gap-2">
        <BlockSkeleton className="size-5" />
        <BlockSkeleton className="h-6 w-48 max-w-full" />
      </div>
      {children}
    </SectionCard>
  );
}

export function KpiRowSkeleton({ items = 4 }: { items?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: items }, (_, index) => (
        <div key={index} className="min-w-0 space-y-1">
          <BlockSkeleton className="h-4 w-24 max-w-full" />
          <BlockSkeleton className="h-8 w-16" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5, columns = 4 }: { rows?: number; columns?: number }) {
  const template = { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` };
  return (
    <div className="space-y-2">
      <div className={cn("grid items-center gap-4", ROW_HEIGHT)} style={template}>
        {Array.from({ length: columns }, (_, index) => (
          <BlockSkeleton key={index} className="h-4 w-full" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className={cn("grid items-center gap-4", ROW_HEIGHT)} style={template}>
          {Array.from({ length: columns }, (_, column) => (
            <BlockSkeleton key={column} className="h-4 w-full" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function TextLinesSkeleton({ lines = 2 }: { lines?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: lines }, (_, index) => (
        <BlockSkeleton
          key={index}
          className={cn("h-4", index === lines - 1 ? "w-2/3" : "w-full")}
        />
      ))}
    </div>
  );
}
