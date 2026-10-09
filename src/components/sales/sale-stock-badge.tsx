import { CircleCheck, Package, PackageX, TriangleAlert, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";

/** Up to this many units the stock is low; up to `ENOUGH` it is fine; above it, plenty. */
const LOW = 3;
const ENOUGH = 10;

const levelOf = (available: number): { icon: LucideIcon; className: string } => {
  if (available <= 0)
    return {
      icon: PackageX,
      className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
    };
  if (available <= LOW)
    return { icon: TriangleAlert, className: "border-amarelo/50 bg-amarelo/10 text-foreground" };
  if (available <= ENOUGH)
    return { icon: Package, className: "border-azul/40 bg-azul/10 text-azul" };
  return { icon: CircleCheck, className: "border-cacto/40 bg-cacto/10 text-cacto" };
};

/**
 * Stock of an article as an icon and the number: the icon and colour change with how much is left,
 * and with none left only the red icon shows. The text for screen readers says the same in words.
 */
export function SaleStockBadge({ available }: { available: number }) {
  const { icon: Icon, className } = levelOf(available);
  const empty = available <= 0;
  const label = empty ? "Sem disponibilidade" : `Disponível: ${available}`;

  return (
    <Badge variant="outline" title={label} className={`shrink-0 gap-1 px-1.5 ${className}`}>
      <Icon className="size-3.5" aria-hidden="true" />
      {empty ? (
        <span className="sr-only">{label}</span>
      ) : (
        <span aria-label={label}>{available}</span>
      )}
    </Badge>
  );
}
