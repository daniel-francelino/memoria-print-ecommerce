import {
  CircleCheck,
  Hammer,
  Package,
  PackageX,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

const LOW = 3;
const ENOUGH = 10;

const levelOf = (available: number): { icon: LucideIcon; tone: StatusTone } => {
  if (available <= 0)
    return {
      icon: PackageX,
      tone: "negative",
    };
  if (available <= LOW) return { icon: TriangleAlert, tone: "warning" };
  if (available <= ENOUGH) return { icon: Package, tone: "info" };
  return { icon: CircleCheck, tone: "success" };
};

export function SaleStockBadge({
  available,
  madeToOrder = false,
}: {
  available: number | null;
  madeToOrder?: boolean;
}) {
  if (available === null) {
    if (!madeToOrder) return null;
    return (
      <StatusBadge
        tone="info"
        icon={Hammer}
        title="Por encomenda"
        iconClassName="size-3.5"
        className="shrink-0 gap-1 px-1.5"
      >
        <span className="sr-only">Por encomenda</span>
      </StatusBadge>
    );
  }
  const { icon: Icon, tone } = levelOf(available);
  const empty = available <= 0;
  const label = empty ? "Sem disponibilidade" : `Disponível: ${available}`;

  return (
    <StatusBadge
      tone={tone}
      icon={Icon}
      title={label}
      iconClassName="size-3.5"
      className="shrink-0 gap-1 px-1.5"
    >
      {empty ? (
        <span className="sr-only">{label}</span>
      ) : (
        <span aria-label={label}>{available}</span>
      )}
    </StatusBadge>
  );
}
