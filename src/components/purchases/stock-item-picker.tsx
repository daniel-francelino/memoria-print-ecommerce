import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PackageSearch, Search } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/admin/empty-state";
import { ListSkeleton } from "@/components/admin/skeletons";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatMoney } from "@/lib/format";
import { searchPurchasable } from "@/lib/purchases/suppliers.functions";
import type { PurchasableItem, SupplierItem } from "@/lib/purchases/types";
import { stockKindLabels } from "@/lib/stock/types";

/**
 * Search of material and packaging items, with what each supplier asks for them. Picking an item
 * (and, when it has offers, one of them) hands it to `onPick`.
 */
export function StockItemPicker({
  supplierId,
  onPick,
}: {
  /** Show first the offers of this supplier. */
  supplierId?: string | undefined;
  onPick: (item: PurchasableItem, offer: SupplierItem | null) => void;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);

  const query = useQuery({
    queryKey: ["purchasable", debounced],
    queryFn: () => searchPurchasable({ data: { ...(debounced ? { search: debounced } : {}) } }),
    placeholderData: keepPreviousData,
  });
  const items = query.data?.ok ? query.data.items : [];

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Pesquisar material ou embalagem"
          aria-label="Pesquisar material ou embalagem"
          className="pl-9"
          maxLength={80}
        />
      </div>

      {query.isLoading ? (
        <ListSkeleton rows={3} height="h-16" />
      ) : query.data && !query.data.ok ? (
        <p className="text-sm text-destructive" role="alert">
          {query.data.message}
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title="Nenhum item encontrado"
          description="Crie o item primeiro em Estoque, ou use uma linha livre."
        />
      ) : (
        <ul className="max-h-72 space-y-2 overflow-y-auto">
          {items.map((item) => {
            const offers = [...item.suppliers].sort(
              (a, b) =>
                Number(b.supplierId === supplierId) - Number(a.supplierId === supplierId) ||
                Number(b.preferred) - Number(a.preferred),
            );
            return (
              <li key={item.id} className="rounded-xl border border-border bg-card p-3 text-sm">
                <p className="font-medium text-foreground">
                  {item.name}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {stockKindLabels[item.kind]}
                    {item.tracked ? "" : " · sem contagem"}
                  </span>
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {offers.map((offer) => (
                    <button
                      key={offer.id}
                      type="button"
                      className="rounded-lg border border-border bg-background px-3 py-1.5 text-left transition-colors hover:bg-accent"
                      onClick={() => onPick(item, offer)}
                    >
                      <span className="block text-foreground">
                        {offer.supplierName}
                        {offer.preferred ? " · preferido" : ""}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {offer.priceCents === null ? "Sem preço" : formatMoney(offer.priceCents)}{" "}
                        por {offer.unitLabel}
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="rounded-lg border border-dashed border-border px-3 py-1.5 text-muted-foreground transition-colors hover:bg-accent"
                    onClick={() => onPick(item, null)}
                  >
                    {offers.length > 0 ? "Outro fornecedor" : "Escolher este item"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
