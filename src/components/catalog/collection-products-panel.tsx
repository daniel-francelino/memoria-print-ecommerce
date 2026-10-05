import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { assignProducts, searchProductsToAssign } from "@/lib/catalog/collections.functions";
import { productStatusLabels, type ProductStatus } from "@/lib/catalog/types";

type CollectionProduct = { id: string; name: string; status: string; category: string | null };

/** Products of a collection, with search to add more and a button to remove them. */
export function CollectionProductsPanel({
  collectionId,
  collectionName,
  collectionActive,
  products,
  canSeeProducts,
  canAssign,
}: {
  collectionId: string;
  collectionName: string;
  collectionActive: boolean;
  products: CollectionProduct[];
  canSeeProducts: boolean;
  canAssign: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState<{ id: string; name: string; from: string } | null>(null);
  const [removing, setRemoving] = useState<CollectionProduct | null>(null);

  const { data: found, isFetching } = useQuery({
    queryKey: ["collection-product-search", collectionId, debounced],
    queryFn: () => searchProductsToAssign({ data: { search: debounced || undefined } }),
    enabled: canAssign && collectionActive && debounced.length > 0,
    placeholderData: keepPreviousData,
  });

  async function change(mode: "add" | "remove", productId: string, success: string) {
    setBusy(true);
    const res = await assignProducts({ data: { collectionId, productIds: [productId], mode } });
    setBusy(false);

    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(success);
    await router.invalidate();
    return true;
  }

  if (!canSeeProducts) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-xl text-foreground">Produtos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          O seu perfil não inclui a consulta de produtos, por isso a lista não é apresentada.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="collection-products" className="space-y-4">
      <div>
        <h2 id="collection-products" className="font-display text-xl text-foreground">
          Produtos da coleção
        </h2>
        <p className="text-sm text-muted-foreground">
          Cada produto pertence a, no máximo, uma coleção.
        </p>
      </div>

      {products.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          Esta coleção ainda não tem produtos.
        </p>
      ) : (
        <ul className="space-y-2">
          {products.map((product) => (
            <li
              key={product.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3"
            >
              <Link
                to="/admin/products/$productId"
                params={{ productId: product.id }}
                className="min-w-0 text-sm text-foreground hover:underline"
              >
                <span className="font-medium">{product.name}</span>
                {product.category ? (
                  <span className="ml-2 text-muted-foreground">{product.category}</span>
                ) : null}
              </Link>
              <span className="flex items-center gap-2">
                <Badge variant="outline">
                  {productStatusLabels[product.status as ProductStatus] ?? product.status}
                </Badge>
                {canAssign ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => setRemoving(product)}
                  >
                    Retirar
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}

      {canAssign ? (
        collectionActive ? (
          <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
            <label htmlFor="assign-search" className="text-sm font-medium text-foreground">
              Adicionar produtos
            </label>
            <Input
              id="assign-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Pesquisar produto por nome"
              maxLength={80}
            />
            {debounced ? (
              found?.ok ? (
                found.products.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum produto encontrado.</p>
                ) : (
                  <ul className={isFetching ? "space-y-1 opacity-70" : "space-y-1"}>
                    {found.products.map((product) => {
                      const here = products.some((item) => item.id === product.id);
                      return (
                        <li
                          key={product.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-sm"
                        >
                          <span>
                            {product.name}
                            {product.collection && !here ? (
                              <span className="ml-2 text-muted-foreground">
                                (na coleção «{product.collection}»)
                              </span>
                            ) : null}
                          </span>
                          {here ? (
                            <span className="text-muted-foreground">Já está nesta coleção</span>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() =>
                                product.collection
                                  ? setMoving({
                                      id: product.id,
                                      name: product.name,
                                      from: product.collection,
                                    })
                                  : void change(
                                      "add",
                                      product.id,
                                      `«${product.name}» adicionado à coleção.`,
                                    )
                              }
                            >
                              Adicionar
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )
              ) : found && !found.ok ? (
                <p className="text-sm text-destructive">{found.message}</p>
              ) : null
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Só é possível adicionar produtos a coleções ativas. Ative a coleção primeiro.
          </p>
        )
      ) : null}

      <ConfirmDialog
        open={moving !== null}
        onOpenChange={(open) => !open && setMoving(null)}
        busy={busy}
        title="Mover produto de coleção?"
        description={
          <p>
            «{moving?.name}» pertence à coleção «{moving?.from}». Passará a pertencer a «
            {collectionName}».
          </p>
        }
        confirmLabel="Mover produto"
        onConfirm={() =>
          moving
            ? change("add", moving.id, `«${moving.name}» movido para «${collectionName}».`)
            : false
        }
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        busy={busy}
        title="Retirar produto da coleção?"
        description={
          <p>
            «{removing?.name}» deixa de pertencer a «{collectionName}». O produto não é alterado de
            outra forma.
          </p>
        }
        confirmLabel="Retirar"
        onConfirm={() =>
          removing
            ? change("remove", removing.id, `«${removing.name}» retirado da coleção.`)
            : false
        }
      />
    </section>
  );
}
