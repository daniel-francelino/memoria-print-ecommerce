import { Globe, Package, PenLine, Printer, Shirt, Tag, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { supplierKindLabels, SupplierKind } from "@/lib/erp/purchases/types";

const styles: Record<SupplierKind, { icon: LucideIcon; className: string }> = {
  [SupplierKind.Printer]: { icon: Printer, className: "border-azul/40 bg-azul/10 text-azul" },
  [SupplierKind.Stationery]: {
    icon: PenLine,
    className: "border-amarelo/50 bg-amarelo/10 text-foreground",
  },
  [SupplierKind.Textile]: {
    icon: Shirt,
    className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
  },
  [SupplierKind.Packaging]: {
    icon: Package,
    className: "border-argila/40 bg-argila/10 text-argila",
  },
  [SupplierKind.Online]: { icon: Globe, className: "border-cacto/40 bg-cacto/10 text-cacto" },
  [SupplierKind.Other]: { icon: Tag, className: "border-border bg-muted text-muted-foreground" },
};

/** What a supplier is: a printer, a stationery shop, an online shop… with an icon and a colour. */
export function SupplierKindBadge({ kind }: { kind: SupplierKind }) {
  const { icon: Icon, className } = styles[kind];
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {supplierKindLabels[kind]}
    </Badge>
  );
}
