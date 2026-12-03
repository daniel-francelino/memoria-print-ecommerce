import { ShieldAlert } from "lucide-react";
import { StatusBadge } from "@/components/shared/admin/status-badge";
import { Badge } from "@/components/shared/ui/badge";
import {
  SupportCategory,
  type SupportRequestKind,
  type SupportStatus,
  supportCategoryLabels,
  supportRequestKindLabels,
  supportStatusLabels,
} from "@/lib/site/support/support-types";
import { supportStatusStyle } from "./support-status-style";
import { SupportText } from "./support-texts";

export function SupportStatusBadge({ status }: { status: SupportStatus }) {
  const style = supportStatusStyle[status];
  return (
    <StatusBadge tone={style.tone} icon={style.icon}>
      {supportStatusLabels[status]}
    </StatusBadge>
  );
}

export function SupportCategoryBadge({
  category,
  kind,
}: {
  category: SupportCategory;
  kind: SupportRequestKind | null;
}) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span>{supportCategoryLabels[category]}</span>
      {category === SupportCategory.DataRequest ? (
        <Badge variant="outline" className="gap-1 border-terracota/40 bg-terracota/10">
          <ShieldAlert className="size-3" aria-hidden="true" />
          {SupportText.DataRequestBadge}
          {kind ? `: ${supportRequestKindLabels[kind]}` : null}
        </Badge>
      ) : null}
    </span>
  );
}
