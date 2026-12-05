import {
  CircleCheck,
  CircleDashed,
  CirclePause,
  FlaskConical,
  Hourglass,
  type LucideIcon,
} from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";
import { MarketState, marketStateLabels } from "@/lib/shared/markets/types";

const styles: Record<MarketState, { icon: LucideIcon; tone: StatusTone }> = {
  [MarketState.Closed]: { icon: CircleDashed, tone: "neutral" },
  [MarketState.Waitlist]: { icon: Hourglass, tone: "info" },
  [MarketState.Pilot]: { icon: FlaskConical, tone: "warning" },
  [MarketState.Open]: { icon: CircleCheck, tone: "success" },
  [MarketState.Paused]: { icon: CirclePause, tone: "draft" },
};

export function MarketStateBadge({ state }: { state: MarketState }) {
  const { icon, tone } = styles[state];
  return (
    <StatusBadge tone={tone} icon={icon}>
      {marketStateLabels[state]}
    </StatusBadge>
  );
}
