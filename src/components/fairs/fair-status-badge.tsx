import {
  Ban,
  CalendarCheck,
  CircleCheck,
  CircleX,
  Hourglass,
  Send,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { fairStatusLabels, FairStatus } from "@/lib/fairs/types";

const statusStyles: Record<FairStatus, { icon: LucideIcon; className: string }> = {
  [FairStatus.Evaluating]: {
    icon: Hourglass,
    className: "border-amarelo/50 bg-amarelo/10 text-foreground",
  },
  [FairStatus.Applied]: { icon: Send, className: "border-azul/40 bg-azul/10 text-azul" },
  [FairStatus.Confirmed]: {
    icon: CircleCheck,
    className: "border-cacto/40 bg-cacto/10 text-cacto",
  },
  [FairStatus.Held]: { icon: CalendarCheck, className: "border-border bg-muted text-foreground" },
  [FairStatus.Cancelled]: {
    icon: Ban,
    className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
  },
  [FairStatus.Rejected]: {
    icon: CircleX,
    className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
  },
};

/** The state of a fair, with an icon and a colour that follow where it is in its life. */
export function FairStatusBadge({ status }: { status: FairStatus }) {
  const { icon: Icon, className } = statusStyles[status];
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {fairStatusLabels[status]}
    </Badge>
  );
}
