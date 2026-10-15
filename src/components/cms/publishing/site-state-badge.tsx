import { useQuery } from "@tanstack/react-query";
import { Clock, LogOut } from "lucide-react";

import { Skeleton } from "@/components/shared/ui/skeleton";
import { getLiveIds } from "@/lib/cms/settings/site.functions";
import type { LiveIds, SiteState } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";

/** Query key of the items on the site now; invalidate it after publishing or restoring. */
export const LIVE_IDS_KEY = ["site-live-ids"] as const;

/**
 * The items in the release the site shows. `live` is null when it cannot be known (the database
 * function is missing); `loading` is true until the first answer.
 */
export function useLiveIds(): { live: LiveIds | null; loading: boolean } {
  const { data, isLoading } = useQuery({ queryKey: LIVE_IDS_KEY, queryFn: () => getLiveIds() });
  return { live: data?.ok ? data.live : null, loading: isLoading };
}

/**
 * The state of an item from what is marked and what is in the release the site shows. Without
 * the second (`live` null) a marked item is shown as «marked», never as «on the air».
 */
export function siteStateOf({
  marked,
  live,
  active = true,
}: {
  marked: boolean;
  /** Whether it is in the live release; null when not known. */
  live: boolean | null;
  /** Still eligible (e.g. active in the ERP); an item that is not leaves at the next publication. */
  active?: boolean;
}): SiteState {
  if (live === null) return marked ? (active ? "marked" : "leaving") : "off";
  if (live) return marked && active ? "live" : "leaving";
  return marked && active ? "marked" : "off";
}

/** State of one item of a kind, looking up whether it is live; null while that is being found out. */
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

/** The same pill, in the same words and colours, wherever an item's place on the site is shown. */
export function SiteStateBadge({
  state,
  className,
}: {
  /** Null while the state is still being found out: a placeholder keeps the row's height. */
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
