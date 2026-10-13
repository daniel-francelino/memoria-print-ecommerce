import { useQuery } from "@tanstack/react-query";
import { Clock, LogOut } from "lucide-react";

import { getLiveIds } from "@/lib/site/site.functions";
import type { LiveIds, SiteState } from "@/lib/site/types";
import { cn } from "@/lib/utils";

/** Query key of the items on the site now; invalidate it after publishing or restoring. */
export const LIVE_IDS_KEY = ["site-live-ids"] as const;

/** The items in the release the site shows (`null` while loading or when it cannot be known). */
export function useLiveIds(): LiveIds | null {
  const { data } = useQuery({ queryKey: LIVE_IDS_KEY, queryFn: () => getLiveIds() });
  return data?.ok ? data.live : null;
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

/** State of one item of a kind, looking up whether it is live. */
export function useSiteState(
  kind: keyof LiveIds,
  id: string,
  marked: boolean,
  active = true,
): SiteState {
  const live = useLiveIds();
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
export function SiteStateBadge({ state, className }: { state: SiteState; className?: string }) {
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
