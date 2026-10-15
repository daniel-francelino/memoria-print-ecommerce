import { Ban, CircleCheck, Clock, Gauge, Trash2, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { shareStateLabels, ShareState } from "@/lib/shared/media/sharing-types";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

const styles: Record<ShareState, { icon: LucideIcon; tone: StatusTone }> = {
  [ShareState.Active]: { icon: CircleCheck, tone: "success" },
  [ShareState.Expired]: { icon: Clock, tone: "neutral" },
  [ShareState.Exhausted]: {
    icon: Gauge,
    tone: "warning",
  },
  [ShareState.Revoked]: {
    icon: Ban,
    tone: "negative",
  },
  [ShareState.Unavailable]: {
    icon: Trash2,
    tone: "neutral",
  },
};

/** The state of a share link: active, expired, out of downloads, revoked or without content. */
export function ShareStatusBadge({ state }: { state: ShareState }) {
  const { icon: Icon, tone } = styles[state];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {shareStateLabels[state]}
    </StatusBadge>
  );
}
