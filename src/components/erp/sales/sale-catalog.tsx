import { ChevronDown, ShoppingBag } from "lucide-react";

import { SelectField } from "@/components/shared/admin/form-fields";
import { ListFilters } from "@/components/shared/admin/list-filters";
import { SearchableEmptyState } from "@/components/shared/admin/searchable-empty-state";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";
import { SaleStockBadge } from "@/components/erp/sales/sale-stock-badge";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useInfiniteScroll } from "@/hooks/shared/use-infinite-scroll";
import { useSaleCatalog } from "@/hooks/erp/sales/use-sale-catalog";
import { useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { formatMoney } from "@/lib/shared/format";
import { type SaleSort, saleSortLabels } from "@/lib/erp/sales/catalog";
import type { CatalogSource } from "@/lib/erp/sales/catalog-sources";
import type { SaleCatalogVariant } from "@/lib/erp/sales/types";
import { cn } from "@/lib/shared/utils";

const sortOptions = (Object.keys(saleSortLabels) as SaleSort[]).map((value) => ({
  value,
  label: saleSortLabels[value],
}));

const GRID = "grid gap-2 sm:grid-cols-2";

/** One article: its picture (opens large) and a button that adds it to the cart. */
function SaleCatalogItem({
  variant,
  thumb,
  inCart,
  inCartLabel,
  allowOutOfStock,
  onAdd,
}: {
  variant: SaleCatalogVariant;
  thumb: string | undefined;
  inCart: number;
  inCartLabel: string;
  allowOutOfStock: boolean;
  onAdd: (variant: SaleCatalogVariant) => void;
}) {
  // Without stock an article cannot be sold, but it can still be put on an order.
  const none = !allowOutOfStock && variant.available !== null && variant.available <= 0;
  const title = `${variant.productName} · ${variant.label}`;
  return (
    <li className="relative flex items-stretch gap-3 rounded-xl border border-border bg-background p-2">
      <ZoomableThumb url={thumb} title={title} className="size-16 rounded-lg" />
      <button
        type="button"
        disabled={none}
        onClick={() => onAdd(variant)}
        className="flex min-h-16 min-w-0 flex-1 items-stretch justify-between gap-2 rounded-lg px-1 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        <span className="min-w-0 self-center pr-8">
          <span className="block font-medium text-foreground">{title}</span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {variant.sku}
            {inCart ? ` · ${inCartLabel} ${inCart}` : null}
          </span>
        </span>
        <span className="shrink-0 self-end text-foreground">{formatMoney(variant.priceCents)}</span>
      </button>
      <span className="absolute right-2 top-2">
        <SaleStockBadge
          available={variant.available}
          madeToOrder={variant.supply === "made_to_order"}
        />
      </span>
    </li>
  );
}

/** Placeholder cards with the same height as the real ones, so nothing jumps when they arrive. */
function SaleCatalogSkeleton({ count }: { count: number }) {
  return (
    <ul className={GRID} role="status" aria-busy="true" aria-label="Carregando artigos">
      {Array.from({ length: count }, (_, index) => (
        <li
          key={index}
          className="flex items-stretch gap-3 rounded-xl border border-border bg-background p-2"
        >
          <Skeleton className="size-16 shrink-0 rounded-lg" />
          <div className="flex flex-1 flex-col justify-center gap-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * The articles that can be sold: search, sort and the project's filters panel (category, collection,
 * availability and options). The database pages, filters and sorts; more articles load as the end
 * of the list comes into view.
 */
export function SaleCatalog({
  fairId,
  source,
  search,
  onSearchChange,
  inCart,
  inCartLabel = "no carrinho",
  allowOutOfStock = false,
  className,
  onAdd,
}: {
  /** Selling at a fair edition: only what is on its stand. */
  fairId?: string | undefined;
  /** Where the articles come from; the sales ones by default. */
  source?: CatalogSource;
  search: string;
  onSearchChange: (value: string) => void;
  /** Quantity of each variation already in the cart (or on the order). */
  inCart: Record<string, number>;
  /** How the quantity already chosen is called: "no carrinho", "na encomenda". */
  inCartLabel?: string;
  /** Articles without stock can still be picked (an order can wait for them). */
  allowOutOfStock?: boolean;
  className?: string;
  onAdd: (variant: SaleCatalogVariant) => void;
}) {
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const catalog = useSaleCatalog({
    search: debouncedSearch,
    fairId,
    ...(source ? { source } : {}),
  });
  // Also while the typed text waits for the debounce: the list on screen is already out of date.
  const loading = catalog.loading || search.trim() !== debouncedSearch;
  const thumbs = useVariantThumbs(catalog.variants.map((variant) => variant.id));
  const sentinel = useInfiniteScroll<HTMLDivElement>(
    catalog.loadMore,
    catalog.hasMore && !catalog.loadingMore && !loading,
  );

  return (
    <div className={cn("space-y-4 rounded-2xl border border-border bg-card p-4", className)}>
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_13rem_auto]">
        <Input
          type="search"
          aria-label="Pesquisar artigo"
          placeholder="Pesquisar artigo por nome ou SKU"
          value={search}
          maxLength={80}
          onChange={(event) => onSearchChange(event.target.value)}
        />
        <SelectField
          id="sale-sort"
          label="Ordenar"
          value={catalog.sort}
          onValueChange={(value) => catalog.setSort(value as SaleSort)}
          options={sortOptions}
        />
        <ListFilters groups={catalog.groups} />
      </div>

      {catalog.error ? <p className="text-sm text-destructive">{catalog.error}</p> : null}
      {loading ? (
        <Skeleton className="h-5 w-24" aria-hidden="true" />
      ) : (
        <p className="h-5 text-sm text-muted-foreground" role="status">
          {catalog.total === 1 ? "1 artigo" : `${catalog.total} artigos`}
        </p>
      )}

      {loading ? (
        <SaleCatalogSkeleton count={8} />
      ) : catalog.variants.length === 0 ? (
        <SearchableEmptyState
          icon={ShoppingBag}
          search={search}
          onClearSearch={() => onSearchChange("")}
          emptyTitle="Nenhum artigo"
          emptyDescription={
            catalog.filtered
              ? "Nenhum artigo com estes filtros."
              : "Só artigos de estoque podem ser vendidos diretamente."
          }
          noResultsDescription="Tente outro nome ou SKU, ou altere os filtros."
        />
      ) : (
        <>
          <ul className={GRID}>
            {catalog.variants.map((variant) => (
              <SaleCatalogItem
                key={variant.id}
                variant={variant}
                thumb={thumbs[variant.id]}
                inCart={inCart[variant.id] ?? 0}
                inCartLabel={inCartLabel}
                allowOutOfStock={allowOutOfStock}
                onAdd={onAdd}
              />
            ))}
          </ul>
          {catalog.loadingMore ? <SaleCatalogSkeleton count={4} /> : null}
          <div ref={sentinel} aria-hidden="true" />
          {/* The same as scrolling to the end, for who cannot scroll (keyboard, screen reader). */}
          {catalog.hasMore && !catalog.loadingMore ? (
            <div className="flex justify-center">
              <Button type="button" variant="outline" size="sm" onClick={catalog.loadMore}>
                <ChevronDown aria-hidden="true" />
                Ver mais artigos
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
