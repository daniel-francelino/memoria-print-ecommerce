import { Images } from "lucide-react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import type { MediaItem } from "@/lib/shared/media/types";
import { cn } from "@/lib/shared/utils";

type ListResult = { ok: true; rows: MediaItem[] } | { ok: false; message: string };

/**
 * The grid of files of a library page: skeleton while loading, the server's message when it
 * failed (with a retry), an empty state, and otherwise one `renderItem` per file.
 */
export function MediaGrid({
  data,
  isLoading,
  isFetching,
  columns,
  skeletons,
  empty,
  onRetry,
  renderItem,
}: {
  data: ListResult | undefined;
  isLoading: boolean;
  isFetching: boolean;
  /** Tailwind grid-cols classes, so each screen picks how dense the grid is. */
  columns: string;
  skeletons: number;
  /** What to show when the folder / search has no files. */
  empty: ReactNode;
  onRetry?: () => void;
  renderItem: (item: MediaItem) => ReactNode;
}) {
  const grid = cn("grid gap-3", columns);

  if (isLoading) {
    return (
      <ul className={grid} role="status" aria-label="Carregando a biblioteca">
        {Array.from({ length: skeletons }, (_, index) => (
          <li key={index} className="space-y-1.5">
            <Skeleton className="aspect-square w-full rounded-lg" />
            <Skeleton className="h-4 w-3/4" />
          </li>
        ))}
      </ul>
    );
  }

  if (!data || !data.ok) {
    return (
      <EmptyState
        icon={Images}
        title="Não foi possível carregar a biblioteca"
        description={data?.ok === false ? data.message : "Verifique sua conexão e tente de novo."}
        action={onRetry ? <Button onClick={onRetry}>Tentar novamente</Button> : undefined}
      />
    );
  }

  if (data.rows.length === 0) return <>{empty}</>;

  return (
    <ul className={cn(grid, isFetching && "opacity-70 transition-opacity")}>
      {data.rows.map((item) => (
        <li key={item.id}>{renderItem(item)}</li>
      ))}
    </ul>
  );
}
