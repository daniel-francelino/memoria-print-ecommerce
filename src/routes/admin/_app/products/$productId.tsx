import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ProductStatusBadge } from "@/components/admin/product-status-badge";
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
  supplyLabels,
  type Product,
  type ProductStatus,
  type Variant,
} from "@/lib/catalog/types";
import { listVariants } from "@/lib/catalog/variants.functions";
import { formatMoney } from "@/lib/format";
import { ProductGallery } from "@/components/media/product-gallery";
import { getProductGallery } from "@/lib/media/links.functions";

export const Route = createFileRoute("/admin/_app/products/$productId")({
  head: adminHead("Produto"),
  beforeLoad: ({ context }) => requireAction(context, "products.view"),
  loader: async ({ params, context }) => ({
    product: await getProduct({ data: { id: params.productId } }),
    options: await listProductFormOptions(),
    gallery: await getProductGallery({ data: { productId: params.productId } }),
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
  const { product: result, options, variants, gallery } = Route.useLoaderData();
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
  // Without variants.view we cannot tell whether there are variations: stay on the safe side.
  const hasVariants = variantCount === null || variantCount > 0;
  // The category and the attributes depend on the variations: only drafts without them can move.
  const categoryLocked = product.status !== "draft" || hasVariants;
  const warnings = [
    product.category && product.category.status !== "active"
      ? `A categoria «${product.category.name}» está inativa. O produto continua a funcionar, mas a categoria já não aparece ao criar novos produtos.`
      : null,
    product.collection && product.collection.status !== "active"
      ? `A coleção «${product.collection.name}» já não está ativa (${product.collection.status === "archived" ? "arquivada" : "em rascunho"}).`
      : null,
  ].filter((warning): warning is string => warning !== null);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <PageHeader
        title={product.name}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Produtos", to: "/admin/products" },
          { label: product.name },
        ]}
        actions={<ProductStatusBadge status={product.status} />}
      />

      {warnings.length > 0 ? (
        <div
          role="status"
          className="space-y-1 rounded-2xl border border-border bg-card p-4 text-sm"
        >
          <p className="font-medium text-foreground">Atenção</p>
          {warnings.map((warning) => (
            <p key={warning} className="text-muted-foreground">
              {warning}
            </p>
          ))}
        </div>
      ) : null}

      <ProductForm
        product={product}
        categories={options.ok ? options.categories : []}
        collections={options.ok ? options.collections : []}
        readOnly={!canUpdate}
        categoryLocked={categoryLocked}
        attributesLocked={hasVariants}
      />

      {gallery.ok ? (
        <ProductGallery
          key={product.id}
          productId={product.id}
          initial={gallery.images}
          canEdit={canUpdate}
          canPick={can(auth, "media.view")}
        />
      ) : null}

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

      <ProductStatusPanel
        product={product}
        hasVariants={hasVariants}
        variants={variants?.ok ? variants.rows : null}
      />
    </div>
  );
}

function ProductStatusPanel({
  product,
  hasVariants,
  variants,
}: {
  product: Product;
  hasVariants: boolean;
  /** Variations of the product, when the user may see them. */
  variants: Variant[] | null;
}) {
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
      {product.status === "draft" && variants ? <ReadinessChecklist variants={variants} /> : null}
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

/** What is still missing before the product can be activated. */
function ReadinessChecklist({ variants }: { variants: Variant[] }) {
  const active = variants.filter((variant) => variant.status === "active");
  const withoutPrice = active.filter((variant) => variant.priceCents <= 0);

  const items = [
    { done: active.length > 0, text: "Pelo menos uma variação ativa" },
    {
      done: active.length > 0 && withoutPrice.length === 0,
      text:
        withoutPrice.length > 0
          ? `Preço superior a zero em todas as variações ativas (faltam ${withoutPrice.length})`
          : "Preço superior a zero em todas as variações ativas",
    },
  ];

  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <p className="text-sm font-medium text-foreground">Para ativar o produto</p>
      <ul className="mt-2 space-y-1 text-sm">
        {items.map((item) => (
          <li key={item.text} className="flex items-center gap-2 text-muted-foreground">
            <span aria-hidden>{item.done ? "✔" : "○"}</span>
            <span>
              {item.text}
              <span className="sr-only">{item.done ? " — cumprido" : " — em falta"}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
