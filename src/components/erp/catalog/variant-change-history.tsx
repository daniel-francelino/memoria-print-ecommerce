import { activeStatusLabels, supplyLabels, type VariantChange } from "@/lib/erp/catalog/types";
import { History } from "lucide-react";
import { formatDateTime, formatMoney } from "@/lib/shared/format";

const fieldLabels: Record<string, string> = {
  price_cents: "Preço",
  cost_cents: "Custo estimado",
  sku: "SKU",
  supply: "Fornecimento",
  status: "Estado",
};

const display = (field: string, value: string | null) => {
  if (value === null) return "—";
  if (field === "price_cents" || field === "cost_cents") return formatMoney(Number(value));
  if (field === "supply") return supplyLabels[value as keyof typeof supplyLabels] ?? value;
  if (field === "status")
    return activeStatusLabels[value as keyof typeof activeStatusLabels] ?? value;
  return value;
};

/** What changed on a variation, newest first as the server sends it. */
export function VariantChangeHistory({ changes }: { changes: VariantChange[] }) {
  return (
    <section aria-labelledby="variant-history" className="space-y-3">
      <h2 id="variant-history" className="flex items-center gap-2 heading-card text-foreground">
        <History className="size-5 text-muted-foreground" aria-hidden="true" />
        Histórico de alterações
      </h2>
      {changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não houve alterações.</p>
      ) : (
        <ul className="space-y-2">
          {changes.map((change) => (
            <li
              key={change.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm"
            >
              <span>
                <span className="font-medium text-foreground">
                  {fieldLabels[change.field] ?? change.field}
                </span>
                <span className="ml-2 text-muted-foreground">
                  {display(change.field, change.oldValue)} →{" "}
                  {display(change.field, change.newValue)}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDateTime(change.changedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
