import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { formatMoney } from "@/lib/shared/format";
import { costQualityLabels, lineNetCents, type SaleItem } from "@/lib/erp/sales/types";

/** The lines of a sale, each with the picture of the variation sold (opens large). */
export function SaleLines({ items }: { items: SaleItem[] }) {
  const thumbs = useVariantThumbs(
    items.flatMap((item) => (item.variantId ? [item.variantId] : [])),
  );

  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm"
        >
          <span className="flex min-w-0 items-center gap-3">
            <ZoomableThumb
              url={item.variantId ? thumbs[item.variantId] : undefined}
              title={item.description}
              className="size-14 shrink-0 rounded-lg"
            />
            <span className="min-w-0">
              <span className="block text-foreground">
                {item.quantity}× {item.description}
              </span>
              <span className="block text-xs text-muted-foreground">
                {item.sku} · {formatMoney(item.unitPriceCents)} cada
                {item.discountCents ? ` · desconto ${formatMoney(item.discountCents)}` : ""}
                {item.returned ? ` · devolvidos ${item.returned}` : ""}
              </span>
            </span>
          </span>
          <span className="text-right">
            <span className="block text-foreground">{formatMoney(lineNetCents(item))}</span>
            {item.costQuality ? (
              <span className="block text-xs text-muted-foreground">
                Custo {item.costCents === null ? "por apurar" : formatMoney(item.costCents)} ·{" "}
                {costQualityLabels[item.costQuality]}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
