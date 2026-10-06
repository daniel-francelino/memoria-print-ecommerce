import { Ban, CircleCheck, Clock, Gauge, Trash2, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { shareStateLabels, type ShareState } from "@/lib/media/sharing-types";

const styles: Record<ShareState, { icon: LucideIcon; className: string }> = {
  active: { icon: CircleCheck, className: "border-cacto/40 bg-cacto/10 text-cacto" },
  expired: { icon: Clock, className: "border-border bg-muted text-muted-foreground" },
  exhausted: { icon: Gauge, className: "border-amarelo/50 bg-amarelo/10 text-foreground" },
  revoked: { icon: Ban, className: "border-terracota/40 bg-terracota/10 text-terracota-escura" },
  unavailable: { icon: Trash2, className: "border-border bg-muted text-muted-foreground" },
};

/** The state of a share link: active, expired, out of downloads, revoked or without content. */
export function ShareStatusBadge({ state }: { state: ShareState }) {
  const { icon: Icon, className } = styles[state];
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {shareStateLabels[state]}
    </Badge>
  );
}
