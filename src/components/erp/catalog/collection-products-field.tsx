import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronsUpDown, Package, Plus, X } from "lucide-react";
import { useState } from "react";

import { ProductStatusBadge } from "@/components/erp/catalog/product-status-badge";
import { Button } from "@/components/shared/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/shared/ui/command";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import { useDebouncedValue } from "@/hooks/shared/use-debounced-value";
import { useProductThumbs } from "@/hooks/erp/catalog/use-thumbs";
import type {
  CollectionProductItem,
  CollectionProductsDraft,
} from "@/hooks/erp/catalog/use-collection-products";
import { searchProductsToAssign } from "@/lib/erp/catalog/collections.functions";
import type { ProductStatus } from "@/lib/erp/catalog/types";

/** Product rows of a collection; edits only touch the local draft until the form is saved. */
export function CollectionProductsField({
  draft,
  canAssign,
  collectionActive,
  disabled,
}: {
  draft: CollectionProductsDraft;
  canAssign: boolean;
  collectionActive: boolean;
  disabled?: boolean | undefined;
}) {
  const canAdd = canAssign && collectionActive;
  const thumbs = useProductThumbs(draft.pickedIds);

  return (
    <section aria-labelledby="collection-products" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="collection-products"
            className="flex items-center gap-2 heading-card text-foreground"
          >
            <Package className="size-5 text-muted-foreground" aria-hidden="true" />
            Produtos da coleção
          </h2>
          <p className="text-sm text-muted-foreground">
            Cada produto pertence a, no máximo, uma coleção.
          </p>
        </div>
        {canAdd ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || !draft.canAddRow}
            onClick={draft.addRow}
          >
            <Plus aria-hidden="true" />
            Adicionar produto
          </Button>
        ) : null}
      </div>

      {draft.rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
          Esta coleção ainda não tem produtos.
        </p>
      ) : (
        <ul className="space-y-2">
          {draft.rows.map((row) => (
            <li
              key={row.key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2"
            >
              {row.product ? (
                <PickedProduct product={row.product} thumb={thumbs[row.product.id]} />
              ) : (
                <ProductPicker
                  excludeIds={draft.pickedIds}
                  disabled={disabled}
                  onPick={(product) => draft.pick(row.key, product)}
                />
              )}
              {canAssign ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={row.product ? `Remover ${row.product.name}` : "Descartar linha"}
                  disabled={disabled}
                  onClick={() => draft.removeRow(row.key)}
                >
                  <X aria-hidden="true" />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canAssign && !collectionActive ? (
        <p className="text-sm text-muted-foreground">
          Só é possível adicionar produtos a coleções ativas. Ative a coleção primeiro.
        </p>
      ) : null}
    </section>
  );
}

function PickedProduct({
  product,
  thumb,
}: {
  product: CollectionProductItem;
  thumb: string | undefined;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3 text-sm">
      <MediaThumb url={thumb} alt="" className="size-10 shrink-0 rounded-md" />
      <Link
        to="/admin/products/$productId"
        params={{ productId: product.id }}
        className="min-w-0 text-foreground hover:underline"
      >
        <span className="font-medium">{product.name}</span>
        {product.category ? (
          <span className="ml-2 text-muted-foreground">{product.category}</span>
        ) : null}
      </Link>
      {product.status ? <ProductStatusBadge status={product.status as ProductStatus} /> : null}
      {product.from ? (
        <span className="text-xs text-muted-foreground">
          Será movido da coleção «{product.from}»
        </span>
      ) : null}
    </div>
  );
}

function ProductPicker({
  excludeIds,
  disabled,
  onPick,
}: {
  excludeIds: string[];
  disabled?: boolean | undefined;
  onPick: (product: CollectionProductItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);

  const { data, isFetching } = useQuery({
    queryKey: ["collection-product-search", debounced],
    queryFn: () => searchProductsToAssign({ data: { search: debounced || undefined } }),
    enabled: open,
    placeholderData: keepPreviousData,
  });
  const options = data?.ok ? data.products.filter((item) => !excludeIds.includes(item.id)) : [];
  const thumbs = useProductThumbs(options.map((item) => item.id));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="min-w-0 flex-1 justify-between font-normal text-muted-foreground sm:max-w-sm"
        >
          Selecionar produto
          <ChevronsUpDown aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            value={search}
            onValueChange={setSearch}
            placeholder="Pesquisar produto por nome"
            maxLength={80}
          />
          <CommandList className={isFetching ? "opacity-70" : undefined}>
            {data && !data.ok ? (
              <p className="px-3 py-4 text-sm text-destructive">{data.message}</p>
            ) : (
              <>
                <CommandEmpty>Nenhum produto encontrado.</CommandEmpty>
                <CommandGroup>
                  {options.map((product) => (
                    <CommandItem
                      key={product.id}
                      value={product.id}
                      onSelect={() => {
                        onPick({ id: product.id, name: product.name, from: product.collection });
                        setOpen(false);
                        setSearch("");
                      }}
                    >
                      <MediaThumb
                        url={thumbs[product.id]}
                        alt=""
                        className="mr-3 size-9 shrink-0 rounded-md"
                      />
                      <span>{product.name}</span>
                      {product.collection ? (
                        <span className="ml-2 text-xs text-muted-foreground">
                          (na coleção «{product.collection}»)
                        </span>
                      ) : null}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
