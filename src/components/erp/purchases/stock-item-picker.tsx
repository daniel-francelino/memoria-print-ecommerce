import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { PackageSearch } from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { Input } from "@/components/shared/ui/input";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useInfiniteScroll } from "@/hooks/shared/use-infinite-scroll";
import { formatMoney } from "@/lib/shared/format";
import { searchPurchasable } from "@/lib/erp/purchases/suppliers.functions";
import type { PurchasableItem, SupplierItem } from "@/lib/erp/purchases/types";
import { stockKindLabels } from "@/lib/erp/stock/types";

/** Items loaded per scroll step. */
const PAGE_SIZE = 20;

/**
 * Search of material and packaging items, with what each supplier asks for them, loaded as the
 * list scrolls. Clicking an item hands it to `onPick`, with the offer of the given supplier when
 * it has one; the offers listed on the card pick that offer instead.
 */
export function StockItemPicker({
  supplierId,
  onPick,
}: {
  /** Show first the offers of this supplier, and pick its offer when the card is clicked. */
  supplierId?: string | undefined;
  onPick: (item: PurchasableItem, offer: SupplierItem | null) => void;
}) {
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);

  const query = useInfiniteQuery({
    queryKey: ["purchasable", debounced],
    queryFn: ({ pageParam }) =>
      searchPurchasable({
        data: {
          page: pageParam,
          pageSize: PAGE_SIZE,
          ...(debounced ? { search: debounced } : {}),
        },
      }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => {
      if (!last.ok) return undefined;
      const loaded = pages.reduce((sum, page) => sum + (page.ok ? page.items.length : 0), 0);
      return loaded < last.total ? pages.length + 1 : undefined;
    },
    placeholderData: keepPreviousData,
  });
  const pages = query.data?.pages ?? [];
  const failed = pages.find((page) => !page.ok);
  const items = pages.flatMap((page) => (page.ok ? page.items : []));

  const sentinel = useInfiniteScroll<HTMLDivElement>(
    () => void query.fetchNextPage(),
    query.hasNextPage && !query.isFetchingNextPage && !query.isPlaceholderData,
  );

  return (
    <div className="space-y-3">
      <Input
        type="search"
        value={search}
        autoFocus
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Pesquisar material ou embalagem"
        aria-label="Pesquisar material ou embalagem"
        maxLength={80}
      />

      {query.isLoading ? (
        <ListSkeleton rows={3} height="h-16" />
      ) : failed && !failed.ok ? (
        <p className="text-sm text-destructive" role="alert">
          {failed.message}
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title="Nenhum item encontrado"
          description="Crie o item primeiro em Estoque, ou use uma linha livre."
        />
      ) : (
        <div className="max-h-80 overflow-y-auto">
          <ul className="space-y-2">
            {items.map((item) => {
              const offers = [...item.suppliers].sort(
                (a, b) =>
                  Number(b.supplierId === supplierId) - Number(a.supplierId === supplierId) ||
                  Number(b.preferred) - Number(a.preferred),
              );
              const own = offers.find((offer) => offer.supplierId === supplierId) ?? null;
              return (
                <li
                  key={item.id}
                  className="relative rounded-xl border border-border bg-card p-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-accent/50"
                >
                  {/* The whole card is the click target; the offers below stay clickable above it. */}
                  <button
                    type="button"
                    aria-label={`Escolher ${item.name}`}
                    className="absolute inset-0 rounded-xl focus-visible:outline-none"
                    onClick={() => onPick(item, own)}
                  />
                  <p className="font-medium text-foreground">
                    {item.name}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {stockKindLabels[item.kind]}
                      {item.tracked ? "" : " · sem contagem"}
                    </span>
                  </p>
                  {offers.length > 0 ? (
                    <div className="relative mt-2 flex flex-wrap gap-2">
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
                            {offer.priceCents === null
                              ? "Sem preço"
                              : formatMoney(offer.priceCents)}{" "}
                            por {offer.unitLabel}
                          </span>
                        </button>
                      ))}
                      <button
                        type="button"
                        className="rounded-lg border border-dashed border-border px-3 py-1.5 text-muted-foreground transition-colors hover:bg-accent"
                        onClick={() => onPick(item, null)}
                      >
                        Outro fornecedor
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <div ref={sentinel} aria-hidden="true" className="h-1" />
          {query.isFetchingNextPage ? <ListSkeleton rows={1} height="h-16" /> : null}
        </div>
      )}
    </div>
  );
}
