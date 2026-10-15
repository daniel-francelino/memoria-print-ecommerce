import {
  Archive,
  Ban,
  CalendarCheck,
  CircleCheck,
  CircleX,
  Hourglass,
  Scale,
  Send,
  Store,
  Tag,
  Tent,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { fairKindLabels, fairStatusLabels, FairKind, FairStatus } from "@/lib/erp/fairs/types";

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

const kindStyles: Record<FairKind, { icon: LucideIcon; className: string }> = {
  [FairKind.Fair]: { icon: Tent, className: "border-argila/40 bg-argila/10 text-argila" },
  [FairKind.Market]: { icon: Store, className: "border-azul/40 bg-azul/10 text-azul" },
  [FairKind.Other]: { icon: Tag, className: "border-border bg-muted text-muted-foreground" },
};

/** What kind of event it is: a fair, a market or something else. */
export function FairKindBadge({ kind }: { kind: FairKind }) {
  const { icon: Icon, className } = kindStyles[kind];
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {fairKindLabels[kind]}
    </Badge>
  );
}

/** The edition took place but its balance is not closed yet. */
export function BalancePendingBadge() {
  return (
    <Badge variant="outline" className="gap-1.5 border-amarelo/50 bg-amarelo/10 text-foreground">
      <Scale className="size-3" aria-hidden="true" />
      Balanço pendente
    </Badge>
  );
}

/** The edition was archived: it stays on record but leaves the active lists. */
export function ArchivedBadge() {
  return (
    <Badge variant="outline" className="gap-1.5 border-border bg-muted text-muted-foreground">
      <Archive className="size-3" aria-hidden="true" />
      Arquivada
    </Badge>
  );
}
