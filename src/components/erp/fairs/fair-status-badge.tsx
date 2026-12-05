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
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

const statusStyles: Record<FairStatus, { icon: LucideIcon; tone: StatusTone }> = {
  [FairStatus.Evaluating]: {
    icon: Hourglass,
    tone: "warning",
  },
  [FairStatus.Applied]: { icon: Send, tone: "info" },
  [FairStatus.Confirmed]: {
    icon: CircleCheck,
    tone: "success",
  },
  [FairStatus.Held]: { icon: CalendarCheck, tone: "neutral" },
  [FairStatus.Cancelled]: {
    icon: Ban,
    tone: "negative",
  },
  [FairStatus.Rejected]: {
    icon: CircleX,
    tone: "negative",
  },
};

export function FairStatusBadge({ status }: { status: FairStatus }) {
  const { icon: Icon, tone } = statusStyles[status];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {fairStatusLabels[status]}
    </StatusBadge>
  );
}

const kindStyles: Record<FairKind, { icon: LucideIcon; tone: StatusTone }> = {
  [FairKind.Fair]: { icon: Tent, tone: "draft" },
  [FairKind.Market]: { icon: Store, tone: "info" },
  [FairKind.Other]: { icon: Tag, tone: "neutral" },
};

export function FairKindBadge({ kind }: { kind: FairKind }) {
  const { icon: Icon, tone } = kindStyles[kind];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {fairKindLabels[kind]}
    </StatusBadge>
  );
}

export function BalancePendingBadge() {
  return (
    <Badge variant="outline" className="gap-1.5 border-amarelo/50 bg-amarelo/10 text-foreground">
      <Scale className="size-3" aria-hidden="true" />
      Balanço pendente
    </Badge>
  );
}

export function ArchivedBadge() {
  return (
    <Badge variant="outline" className="gap-1.5 border-border bg-muted text-muted-foreground">
      <Archive className="size-3" aria-hidden="true" />
      Arquivada
    </Badge>
  );
}
