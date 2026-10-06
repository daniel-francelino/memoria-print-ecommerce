import { useQuery } from "@tanstack/react-query";
import { HardDrive } from "lucide-react";

import { QUOTA_ALERT_RATIO, QUOTA_WARN_RATIO, formatBytes } from "@/lib/media/limits";
import { getStorageUsage } from "@/lib/media/media.functions";

/** Query key to refresh after an upload or a deletion. */
export const STORAGE_USAGE_KEY = ["media-storage"] as const;

/** How much of the storage limit is taken: a bar plus the figures as text (never only a colour). */
export function StorageMeter() {
  const query = useQuery({
    queryKey: STORAGE_USAGE_KEY,
    queryFn: () => getStorageUsage(),
    staleTime: 30_000,
  });

  if (!query.data?.ok) return null;
  const { usedBytes, limitBytes, files } = query.data.usage;
  const ratio = limitBytes > 0 ? Math.min(usedBytes / limitBytes, 1) : 0;
  const percent = Math.round(ratio * 100);
  const state = ratio >= QUOTA_ALERT_RATIO ? "alert" : ratio >= QUOTA_WARN_RATIO ? "warning" : "ok";
  const bar = { ok: "bg-cacto", warning: "bg-amarelo", alert: "bg-terracota" }[state];
  const note = {
    ok: null,
    warning: "A aproximar-se do limite.",
    alert: "Quase cheio: novos ficheiros podem ser recusados.",
  }[state];

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
      <span className="flex items-center gap-2 text-foreground">
        <HardDrive className="size-4 text-muted-foreground" aria-hidden="true" />
        Armazenamento
      </span>
      <div
        role="progressbar"
        aria-label="Armazenamento usado"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 min-w-32 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={`h-full ${bar}`}
          style={{ width: `${Math.max(percent, usedBytes > 0 ? 1 : 0)}%` }}
        />
      </div>
      <span className="text-foreground">
        {formatBytes(usedBytes)} de {formatBytes(limitBytes)} ({percent} %)
      </span>
      <span className="text-muted-foreground">
        {files === 1 ? "1 ficheiro" : `${files} ficheiros`}
        {note ? ` · ${note}` : ""}
      </span>
    </div>
  );
}
