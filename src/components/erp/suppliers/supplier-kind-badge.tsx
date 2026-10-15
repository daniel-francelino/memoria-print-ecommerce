import { Globe, Package, PenLine, Printer, Shirt, Tag, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { supplierKindLabels, SupplierKind } from "@/lib/erp/purchases/types";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

const styles: Record<SupplierKind, { icon: LucideIcon; tone: StatusTone }> = {
  [SupplierKind.Printer]: { icon: Printer, tone: "info" },
  [SupplierKind.Stationery]: {
    icon: PenLine,
    tone: "warning",
  },
  [SupplierKind.Textile]: {
    icon: Shirt,
    tone: "negative",
  },
  [SupplierKind.Packaging]: {
    icon: Package,
    tone: "draft",
  },
  [SupplierKind.Online]: { icon: Globe, tone: "success" },
  [SupplierKind.Other]: { icon: Tag, tone: "neutral" },
};

/** What a supplier is: a printer, a stationery shop, an online shop… with an icon and a colour. */
export function SupplierKindBadge({ kind }: { kind: SupplierKind }) {
  const { icon: Icon, tone } = styles[kind];
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {supplierKindLabels[kind]}
    </StatusBadge>
  );
}
