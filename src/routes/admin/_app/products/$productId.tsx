import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ProductForm } from "@/components/catalog/product-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import {
  deleteProduct,
  getProduct,
  listProductFormOptions,
  setProductStatus,
} from "@/lib/catalog/products.functions";
import {
  activeStatusLabels,
  productStatusLabels,
  supplyLabels,
  type Product,
  type ProductStatus,
} from "@/lib/catalog/types";
import { listVariants } from "@/lib/catalog/variants.functions";
import { formatMoney } from "@/lib/format";

export const Route = createFileRoute("/admin/_app/products/$productId")({
  head: adminHead("Produto"),
  beforeLoad: ({ context }) => requireAction(context, "products.view"),
  loader: async ({ params, context }) => ({
    product: await getProduct({ data: { id: params.productId } }),
    options: await listProductFormOptions(),
    variants: can(context.auth, "variants.view")
      ? await listVariants({
          data: {
            page: 1,
            pageSize: 50,
            status: "all",
            supply: "all",
            productId: params.productId,
          },
        })
      : null,
  }),
  pendingComponent: () => <PageSkeleton />,
  component: ProductPage,
});

function ProductPage() {
  const { product: result, options, variants } = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <EmptyState
        title="Produto indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/products">Voltar aos produtos</Link>
          </Button>
        }
      />
    );
  }

  const { product, variantCount } = result;
  const canUpdate = can(auth, "products.update");
  // The category depends on the attributes of its variations: only drafts without them can move.
  const categoryLocked = product.status !== "draft" || (variantCount ?? 0) > 0;

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader
        title={product.name}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Produtos", to: "/admin/products" },
          { label: product.name },
        ]}
        actions={<Badge variant="outline">{productStatusLabels[product.status]}</Badge>}
      />

      <ProductForm
        product={product}
        categories={options.ok ? options.categories : []}
        collections={options.ok ? options.collections : []}
        readOnly={!canUpdate}
        categoryLocked={categoryLocked}
      />

      {variants ? (
        <section aria-labelledby="product-variants" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="product-variants" className="font-display text-xl text-foreground">
                Variações
              </h2>
              <p className="text-sm text-muted-foreground">
                O que se vende em concreto: cada combinação de opções, com SKU e preço.
              </p>
            </div>
            {can(auth, "variants.create") && product.status !== "archived" ? (
              <Button asChild variant="outline">
                <Link to="/admin/variants/new" search={{ productId: product.id }}>
                  Nova variação
                </Link>
              </Button>
            ) : null}
          </div>

          {!variants.ok ? (
            <p className="text-sm text-destructive">{variants.message}</p>
          ) : variants.rows.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
              Este produto ainda não tem variações. Sem uma variação ativa não pode ser ativado.
            </p>
          ) : (
            <ul className="space-y-2">
              {variants.rows.map((variant) => (
                <li key={variant.id}>
                  <Link
                    to="/admin/variants/$variantId"
                    params={{ variantId: variant.id }}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm transition-colors hover:bg-accent"
                  >
                    <span className="min-w-0">
                      <span className="font-medium text-foreground">{variant.label}</span>
                      <span className="ml-2 text-muted-foreground">{variant.sku}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-foreground">{formatMoney(variant.priceCents)}</span>
                      <span className="text-muted-foreground">{supplyLabels[variant.supply]}</span>
                      <Badge variant="outline">{activeStatusLabels[variant.status]}</Badge>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <ProductStatusPanel product={product} hasVariants={(variantCount ?? 0) > 0} />
    </div>
  );
}

function ProductStatusPanel({ product, hasVariants }: { product: Product; hasVariants: boolean }) {
  const auth = useAuth();
  const router = useRouter();
  const canUpdate = can(auth, "products.update");
  const canDelete = can(auth, "products.delete");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);

  if (!canUpdate && !canDelete) return null;

  async function change(status: ProductStatus, success: string) {
    setBusy(true);
    const res = await setProductStatus({ data: { id: product.id, status } });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(success);
    await router.invalidate();
    return true;
  }

  async function remove() {
    setBusy(true);
    const res = await deleteProduct({ data: { id: product.id } });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(`Produto «${product.name}» eliminado.`);
    await router.navigate({ to: "/admin/products" });
    return true;
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-xl text-foreground">Estado do produto</h2>
      <p className="text-sm text-muted-foreground">
        {product.status === "draft"
          ? "Em rascunho: ainda não pode ser vendido nem encomendado."
          : product.status === "active"
            ? "Ativo: disponível para novas vendas e encomendas."
            : "Arquivado: não aceita novas vendas nem encomendas. O histórico mantém-se."}
      </p>
      <div className="flex flex-wrap gap-2">
        {product.status === "draft" && canUpdate ? (
          <Button disabled={busy} onClick={() => void change("active", "Produto ativado.")}>
            Ativar produto
          </Button>
        ) : null}
        {product.status === "active" && canUpdate ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void change("draft", "Produto voltou a rascunho.")}
          >
            Voltar a rascunho
          </Button>
        ) : null}
        {product.status === "archived" && canDelete ? (
          <Button
            disabled={busy}
            onClick={() => void change("draft", "Produto reaberto como rascunho.")}
          >
            Reabrir como rascunho
          </Button>
        ) : null}
        {product.status !== "archived" && canDelete ? (
          <Button variant="outline" disabled={busy} onClick={() => setConfirm("archive")}>
            Arquivar produto
          </Button>
        ) : null}
        {product.status === "draft" && canDelete && !hasVariants ? (
          <Button variant="outline" disabled={busy} onClick={() => setConfirm("delete")}>
            Eliminar produto
          </Button>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirm === "archive"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title="Arquivar produto?"
        description={
          <p>
            «{product.name}» deixa de aceitar novas vendas e encomendas. As operações existentes
            mantêm-se consultáveis.
          </p>
        }
        confirmLabel="Arquivar"
        onConfirm={() => change("archived", "Produto arquivado.")}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title="Eliminar produto?"
        description={<p>O rascunho «{product.name}» será eliminado de forma definitiva.</p>}
        confirmLabel="Eliminar produto"
        onConfirm={remove}
      />
    </section>
  );
}
