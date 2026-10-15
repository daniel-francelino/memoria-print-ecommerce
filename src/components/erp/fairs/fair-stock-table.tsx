import { CircleCheck, TriangleAlert } from "lucide-react";

import { StatusBadge } from "@/components/shared/admin/status-badge";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { packingDifference, type PackingItem } from "@/lib/erp/fairs/types";

import { RemoveButton } from "./fair-panels-shared";
import { qty } from "./fair-stock-shared";

const headings: { label: string; align: "left" | "right" }[] = [
  { label: "Artigo", align: "left" },
  { label: "Previsto", align: "right" },
  { label: "Levado", align: "right" },
  { label: "Vendido", align: "right" },
  { label: "Dev. cliente", align: "right" },
  { label: "Regresso", align: "right" },
  { label: "Perdas", align: "right" },
  { label: "Na banca", align: "right" },
  { label: "Reconciliação", align: "left" },
];

const stateOf = (item: PackingItem) =>
  item.isCarried ? "Levado" : item.isReserved ? "Reservado" : "Só previsto";

/** The packing list of a fair with its reconciliation, one line per item. */
export function FairStockTable({
  packing,
  thumbs,
  canRemove,
  busy,
  onRemove,
}: {
  packing: PackingItem[];
  /** Thumbnail address by variant id. */
  thumbs: Record<string, string | undefined>;
  /** Items that are only planned can leave the list. */
  canRemove: boolean;
  busy: boolean;
  onRemove: (item: PackingItem) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Lista de artigos e reconciliação</caption>
        <thead className="border-b border-border text-xs text-muted-foreground">
          <tr>
            {headings.map((heading) => (
              <th
                key={heading.label}
                scope="col"
                className={`px-3 py-2 font-medium ${heading.align === "right" ? "text-right" : ""}`}
              >
                {heading.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {packing.map((item) => (
            <FairStockRow
              key={item.id}
              item={item}
              thumb={item.variantId ? thumbs[item.variantId] : undefined}
              removable={canRemove && !item.isReserved}
              busy={busy}
              onRemove={() => onRemove(item)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FairStockRow({
  item,
  thumb,
  removable,
  busy,
  onRemove,
}: {
  item: PackingItem;
  thumb: string | undefined;
  removable: boolean;
  busy: boolean;
  onRemove: () => void;
}) {
  const diff = packingDifference(item);
  return (
    <tr className="border-t border-border">
      <td className="px-3 py-2 text-foreground">
        <span className="flex items-center gap-3">
          {item.variantId ? (
            <ZoomableThumb url={thumb} title={item.name} className="size-10 rounded-md" />
          ) : null}
          <span>
            {item.name}
            <span className="block text-xs text-muted-foreground">{stateOf(item)}</span>
          </span>
        </span>
      </td>
      <td className="px-3 py-2 text-right">{qty(item.planned)}</td>
      <td className="px-3 py-2 text-right">
        {qty(item.carried)}
        {item.reinforced > 0 ? (
          <span className="block text-xs text-muted-foreground">
            +{qty(item.reinforced)} reforço
          </span>
        ) : null}
      </td>
      <td className="px-3 py-2 text-right">{qty(item.sold)}</td>
      <td className="px-3 py-2 text-right">{qty(item.customerReturns)}</td>
      <td className="px-3 py-2 text-right">{qty(item.returned)}</td>
      <td className="px-3 py-2 text-right">{qty(item.lost)}</td>
      <td className="px-3 py-2 text-right">{qty(item.atFair)}</td>
      <td className="px-3 py-2">
        {!item.isCarried ? (
          "—"
        ) : diff === 0 ? (
          <StatusBadge tone="success" icon={CircleCheck}>
            Certo
          </StatusBadge>
        ) : (
          <StatusBadge tone="negative" icon={TriangleAlert}>
            Diferença {qty(diff)}
          </StatusBadge>
        )}
      </td>
      {removable ? (
        <td className="px-3 py-2">
          <RemoveButton
            label={`Remover ${item.name} da lista`}
            disabled={busy}
            onClick={onRemove}
          />
        </td>
      ) : null}
    </tr>
  );
}
