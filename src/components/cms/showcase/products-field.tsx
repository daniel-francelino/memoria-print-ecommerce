import { useQuery } from "@tanstack/react-query";
import { Package, Plus, X } from "lucide-react";
import { useState } from "react";

import { WarningTip } from "@/components/shared/admin/warning-tip";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Input } from "@/components/shared/ui/input";
import { Skeleton } from "@/components/shared/ui/skeleton";
import type { ProductsField } from "@/lib/shared/content/blocks";
import { listProductChoices, type ProductChoice } from "@/lib/cms/showcase/showcase.functions";

import { RowActions, SortableList, SortableRow, useSortableOrder } from "@/components/cms/editor/sortable-list";

/**
 * Picks products of the showcase for a section, in the order it shows them. Only products that are
 * on the site can be added; one picked earlier that left the site is flagged and is skipped when
 * the section is drawn.
 */
export function ProductsEditor({
  field,
  value,
  onChange,
  error,
  disabled,
}: {
  field: ProductsField;
  value: unknown;
  onChange: (next: string[]) => void;
  error?: string | undefined;
  disabled: boolean;
}) {
  const ids = Array.isArray(value) ? (value as string[]) : [];
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const choices = useQuery({
    queryKey: ["site-product-choices"],
    queryFn: () => listProductChoices(),
    staleTime: 30_000,
  });
  const all: ProductChoice[] = choices.data?.ok ? choices.data.products : [];
  const byId = new Map(all.map((product) => [product.id, product]));
  const loading = choices.isLoading;

  const order = useSortableOrder({ list: ids, onChange, idOf: (id) => id });
  const full = ids.length >= field.max;

  const query = search.trim().toLowerCase();
  const available = all.filter(
    (product) =>
      !ids.includes(product.id) &&
      (!query ||
        product.title.toLowerCase().includes(query) ||
        product.artCode.toLowerCase().includes(query) ||
        (product.collectionName ?? "").toLowerCase().includes(query)),
  );

  return (
    <fieldset className="space-y-3 rounded-2xl border border-border p-4">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-foreground">
        {field.label}
        {field.hint ? <InfoTip label={`Sobre: ${field.label}`}>{field.hint}</InfoTip> : null}
      </legend>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {ids.length} de {field.max} produtos. Arraste para mudar a ordem.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || full}
          onClick={() => {
            setSearch("");
            setAdding(true);
          }}
        >
          <Plus aria-hidden />
          {full ? `Limite de ${field.max} atingido` : "Adicionar produto"}
        </Button>
      </div>

      {ids.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
          <Package className="size-4 shrink-0" aria-hidden />
          Nenhum produto escolhido: a seção mostra prints sorteados do catálogo.
        </p>
      ) : (
        <SortableList order={order} as="ol">
          {ids.map((id, index) => {
            const product = byId.get(id);
            return (
              <ProductRow
                key={id}
                id={id}
                index={index}
                count={ids.length}
                product={product}
                name={product?.title ?? "produto"}
                loading={loading}
                missing={!loading && !product}
                disabled={disabled}
                onStep={(direction) => order.step(index, direction)}
                onRemove={() => order.remove(index)}
              />
            );
          })}
        </SortableList>
      )}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="size-5 text-muted-foreground" aria-hidden />
              Escolher produto
            </DialogTitle>
            <DialogDescription>
              Os produtos que estão na vitrine do site. Para um produto aparecer aqui, marque-o em
              Catálogo.
            </DialogDescription>
          </DialogHeader>
          <Input
            type="search"
            aria-label="Procurar produto"
            placeholder="Procurar por nome, código ou coleção"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-11 md:h-10"
          />
          <ul className="max-h-80 space-y-1.5 overflow-y-auto">
            {loading ? (
              <Skeleton className="h-14 w-full rounded-xl" />
            ) : available.length === 0 ? (
              <li className="rounded-xl bg-areia-clara px-3 py-6 text-center text-sm text-muted-foreground">
                {all.length === 0
                  ? "Ainda não há produtos na vitrine do site."
                  : "Nenhum produto encontrado."}
              </li>
            ) : (
              available.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-1.5 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => {
                      onChange([...ids, product.id]);
                      if (ids.length + 1 >= field.max) setAdding(false);
                    }}
                  >
                    <MediaThumb
                      url={product.imageUrl}
                      alt=""
                      className="size-12 shrink-0 rounded-lg"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-foreground">
                        {product.title}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[product.artCode, product.collectionName].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAdding(false)}>
              <X aria-hidden />
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </fieldset>
  );
}

function ProductRow({
  id,
  index,
  count,
  product,
  name,
  loading,
  missing,
  disabled,
  onStep,
  onRemove,
}: {
  id: string;
  index: number;
  count: number;
  product: ProductChoice | undefined;
  name: string;
  loading: boolean;
  missing: boolean;
  disabled: boolean;
  onStep: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <SortableRow
      as="li"
      id={id}
      label={name}
      disabled={disabled}
      sortable={count > 1}
      className={`flex items-center gap-2 rounded-xl border bg-card p-1.5 ${missing ? "border-terracota-escura/50" : "border-border"}`}
    >
      {(handle) => (
        <>
          {handle}
          <span className="w-4 shrink-0 text-center text-xs font-medium text-muted-foreground">
            {index + 1}
          </span>
          {loading ? (
            <Skeleton className="size-12 rounded-lg" />
          ) : (
            <MediaThumb url={product?.imageUrl} alt="" className="size-12 shrink-0 rounded-lg" />
          )}
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
              <span className="truncate">
                {product?.title ?? (loading ? "Carregando…" : "Produto fora do site")}
              </span>
              {missing ? <WarningTip label="Não aparece: já não está na vitrine do site." /> : null}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {[product?.artCode, product?.collectionName].filter(Boolean).join(" · ")}
            </p>
          </div>
          <RowActions
            label={name}
            index={index}
            count={count}
            onStep={onStep}
            onRemove={onRemove}
            disabled={disabled}
          />
        </>
      )}
    </SortableRow>
  );
}
