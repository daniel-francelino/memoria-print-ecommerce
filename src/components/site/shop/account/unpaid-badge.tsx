import { CircleAlert, Clock, Info, TimerOff, type LucideIcon } from "lucide-react";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import type { UnpaidPhaseKey } from "@/lib/site/shop/shop-texts";

const PHASE_ICON: Record<UnpaidPhaseKey, LucideIcon> = {
  awaiting: Clock,
  processing: Clock,
  review: Info,
  expired: TimerOff,
  failed: CircleAlert,
};

const PHASE_TONE: Record<UnpaidPhaseKey, string> = {
  awaiting: "border-azul/40 text-tinta",
  processing: "border-azul/40 text-tinta",
  review: "border-azul/40 text-tinta",
  expired: "border-borda text-tinta-suave",
  failed: "border-terracota-escura/40 text-terracota-escura",
};

export function UnpaidBadge({ phase }: { phase: UnpaidPhaseKey }) {
  const label = useShopTexts().unpaid.badges[phase];
  const Icon = PHASE_ICON[phase];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border bg-areia px-3 py-1 text-xs font-semibold",
        PHASE_TONE[phase],
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {label}
    </span>
  );
}
