import { useQuery } from "@tanstack/react-query";
import { Clock, LogOut } from "lucide-react";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { getLiveIds } from "@/lib/cms/settings/site.functions";
import type { LiveIds, SiteState } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";

export const LIVE_IDS_KEY = ["site-live-ids"] as const;

export function useLiveIds(): { live: LiveIds | null; loading: boolean } {
  const { data, isLoading } = useQuery({ queryKey: LIVE_IDS_KEY, queryFn: () => getLiveIds() });
  return { live: data?.ok ? data.live : null, loading: isLoading };
}

export function siteStateOf({
  marked,
  live,
  active = true,
}: {
  marked: boolean;
  live: boolean | null;
  active?: boolean;
}): SiteState {
  if (live === null) return marked ? (active ? "marked" : "leaving") : "off";
  if (live) return marked && active ? "live" : "leaving";
  return marked && active ? "marked" : "off";
}

export function useSiteState(
  kind: keyof LiveIds,
  id: string,
  marked: boolean,
  active = true,
): SiteState | null {
  const { live, loading } = useLiveIds();
  if (loading) return null;
  return siteStateOf({ marked, live: live ? live[kind].includes(id) : null, active });
}

export const siteStateLabels: Record<SiteState, string> = {
  off: "Fora do site",
  marked: "Entra na próxima publicação",
  live: "No ar",
  leaving: "Sai na próxima publicação",
};

const styles: Record<SiteState, string> = {
  off: "bg-areia-escura text-foreground",
  marked: "border border-azul text-azul",
  live: "bg-cacto text-primary-foreground",
  leaving: "border border-terracota-escura text-terracota-escura",
};

export function SiteStateBadge({
  state,
  className,
}: {
  state: SiteState | null;
  className?: string;
}) {
  if (state === null) {
    return (
      <Skeleton
        role="status"
        aria-label="Carregando o estado"
        className={cn("h-5 w-36 rounded-full", className)}
      />
    );
  }
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        styles[state],
        className,
      )}
    >
      {state === "marked" ? <Clock className="size-3" aria-hidden /> : null}
      {state === "leaving" ? <LogOut className="size-3" aria-hidden /> : null}
      {siteStateLabels[state]}
    </span>
  );
}
