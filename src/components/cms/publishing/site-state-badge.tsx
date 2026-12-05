import { Clock, LogOut } from "lucide-react";
import { Skeleton } from "@/components/shared/ui/skeleton";
import type { SiteState } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import { siteStateLabels } from "@/lib/cms/publishing/site-state";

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
