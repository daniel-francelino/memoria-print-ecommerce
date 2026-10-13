import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Package, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import { useState } from "react";

import { InfoTip } from "@/components/admin/info-tip";
import { MediaThumb } from "@/components/media/media-thumb";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { ProductsField } from "@/lib/site/blocks";
import { listProductChoices, type ProductChoice } from "@/lib/site/showcase.functions";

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

  const move = (index: number, direction: -1 | 1) => {
    const next = [...ids];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target] as string, next[index] as string];
    onChange(next);
  };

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

      {ids.length === 0 ? (
        <p className="flex items-center gap-2 rounded-xl bg-areia-clara px-3 py-3 text-sm text-muted-foreground">
          <Package className="size-4 shrink-0" aria-hidden />
          Nenhum escolhido: a secção mostra prints sorteados do catálogo.
        </p>
      ) : (
        <ol className="space-y-1.5">
          {ids.map((id, index) => {
            const product = byId.get(id);
            const missing = !loading && !product;
            const name = product?.title ?? "produto";
            return (
              <li
                key={id}
                className="flex items-center gap-2 rounded-xl border border-border bg-card p-1.5"
              >
                {loading ? (
                  <Skeleton className="size-10 rounded-lg" />
                ) : (
                  <MediaThumb
                    url={product?.imageUrl}
                    alt=""
                    className="size-10 shrink-0 rounded-lg"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-foreground">
                    {product?.title ?? (loading ? "Carregando…" : "Produto fora do site")}
                  </p>
                  <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                    {missing ? (
                      <>
                        <TriangleAlert className="size-3.5 text-terracota-escura" aria-hidden />
                        Não aparece: já não está na montra do site.
                      </>
                    ) : (
                      [product?.artCode, product?.collectionName].filter(Boolean).join(" · ")
                    )}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Subir ${name}`}
                  disabled={disabled || index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Descer ${name}`}
                  disabled={disabled || index === ids.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-destructive"
                  aria-label={`Tirar ${name}`}
                  disabled={disabled}
                  onClick={() => onChange(ids.filter((item) => item !== id))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            );
          })}
        </ol>
      )}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || ids.length >= field.max}
        onClick={() => {
          setSearch("");
          setAdding(true);
        }}
      >
        <Plus aria-hidden />
        {ids.length >= field.max ? `Limite de ${field.max} atingido` : "Adicionar produto"}
      </Button>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Package className="size-5 text-muted-foreground" aria-hidden />
              Escolher produto
            </DialogTitle>
            <DialogDescription>
              Os produtos que estão na montra do site. Para um produto aparecer aqui, marque-o em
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
                  ? "Ainda não há produtos na montra do site."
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
