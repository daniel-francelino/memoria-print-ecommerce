import { useQuery } from "@tanstack/react-query";
import { HardDrive } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { QUOTA_ALERT_RATIO, QUOTA_WARN_RATIO, formatBytes } from "@/lib/media/limits";
import { getStorageUsage } from "@/lib/media/media.functions";

/** Query key to refresh after an upload or a deletion. */
export const STORAGE_USAGE_KEY = ["media-storage"] as const;

/** Shows storage usage in a dialog so it stays available without taking space in the library. */
export function StorageMeter({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const query = useQuery({
    queryKey: STORAGE_USAGE_KEY,
    queryFn: () => getStorageUsage(),
    staleTime: 30_000,
    enabled: open,
  });

  const usage = query.data?.ok ? query.data.usage : null;
  const ratio = usage && usage.limitBytes > 0 ? Math.min(usage.usedBytes / usage.limitBytes, 1) : 0;
  const percent = Math.round(ratio * 100);
  const state = ratio >= QUOTA_ALERT_RATIO ? "alert" : ratio >= QUOTA_WARN_RATIO ? "warning" : "ok";
  const bar = { ok: "bg-cacto", warning: "bg-amarelo", alert: "bg-terracota" }[state];
  const note = {
    ok: null,
    warning: "A aproximar-se do limite.",
    alert: "Quase cheio: novos ficheiros podem ser recusados.",
  }[state];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-xl">
            <HardDrive className="size-5 text-argila" aria-hidden="true" />
            Armazenamento
          </DialogTitle>
          <DialogDescription>
            Espaço ocupado pelos ficheiros guardados na biblioteca multimédia.
          </DialogDescription>
        </DialogHeader>

        {query.isLoading ? (
          <div className="space-y-4 py-2" role="status" aria-label="A carregar armazenamento">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-3 w-full rounded-full" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        ) : usage ? (
          <div className="space-y-4 rounded-xl border border-border bg-muted/40 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-2xl font-semibold text-foreground">
                {formatBytes(usage.usedBytes)}
              </span>
              <span className="text-sm text-muted-foreground">
                de {formatBytes(usage.limitBytes)} ({percent} %)
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Armazenamento usado"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-3 overflow-hidden rounded-full bg-areia-escura"
            >
              <div
                className={`h-full rounded-full transition-[width] ${bar}`}
                style={{ width: `${Math.max(percent, usage.usedBytes > 0 ? 1 : 0)}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-foreground">
                {usage.files === 1 ? "1 ficheiro" : `${usage.files} ficheiros`}
              </span>
              {note ? <span className="text-argila">{note}</span> : null}
            </div>
          </div>
        ) : (
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              {query.data && !query.data.ok
                ? query.data.message
                : "Não foi possível consultar o armazenamento."}
            </p>
            <Button
              variant="outline"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              Tentar novamente
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
