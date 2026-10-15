import { Skeleton } from "@/components/shared/ui/skeleton";

/**
 * The point of sale while one of its screens loads: the shape of its header and of a list of cards.
 * It shows in the full-screen shell, so going from Gestão to the PDV never flashes the old page.
 */
export function PosPageSkeleton() {
  return (
    <div
      className="min-h-dvh"
      role="status"
      aria-busy="true"
      aria-label="Carregando o ponto de venda"
    >
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <Skeleton className="size-9 rounded-md" />
        <div className="space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-56 max-w-full" />
        </div>
      </div>
      <div className="mx-auto max-w-5xl space-y-4 p-4">
        <Skeleton className="h-11 w-full rounded-md" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-32 w-full rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  );
}
