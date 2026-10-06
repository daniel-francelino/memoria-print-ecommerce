import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Archive, ArchiveRestore, Check, PencilLine, Trash2, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ProductStatusBadge } from "@/components/admin/product-status-badge";
import { ProductForm } from "@/components/catalog/product-form";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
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
import { type Product, type ProductStatus, type Variant } from "@/lib/catalog/types";
import { listVariants } from "@/lib/catalog/variants.functions";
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
        actions={
          <>
            <ProductStatusBadge status={product.status} />
            <ProductStatusActions product={product} hasVariants={hasVariants} />
          </>
        }
      />

      {product.status === "draft" && canUpdate && variants?.ok ? (
        <ReadinessChecklist variants={variants.rows} />
      ) : null}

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
        gallery={
          gallery.ok
            ? {
                initial: gallery.images,
                canEdit: canUpdate,
                canPick: can(auth, "media.view"),
              }
            : undefined
        }
        variants={
          variants?.ok
            ? {
                rows: variants.rows,
                addAllowed: product.status !== "archived",
                permissions: {
                  canCreate: can(auth, "variants.create"),
                  canManage: can(auth, "variants.delete"),
                  canEditPrice: can(auth, "prices.update"),
                  canSeeCost: can(auth, "costs.view"),
                  canEditCost: can(auth, "costs.view") && can(auth, "prices.update"),
                },
              }
            : undefined
        }
      />
    </div>
  );
}

function ProductStatusActions({
  product,
  hasVariants,
}: {
  product: Product;
  hasVariants: boolean;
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

  const actions: {
    label: string;
    icon: LucideIcon;
    show: boolean;
    onClick: () => void;
  }[] = [
    {
      label: "Ativar produto",
      icon: Check,
      show: product.status === "draft" && canUpdate,
      onClick: () => void change("active", "Produto ativado."),
    },
    {
      label: "Voltar a rascunho",
      icon: PencilLine,
      show: product.status === "active" && canUpdate,
      onClick: () => void change("draft", "Produto voltou a rascunho."),
    },
    {
      label: "Reabrir como rascunho",
      icon: ArchiveRestore,
      show: product.status === "archived" && canDelete,
      onClick: () => void change("draft", "Produto reaberto como rascunho."),
    },
    {
      label: "Arquivar produto",
      icon: Archive,
      show: product.status !== "archived" && canDelete,
      onClick: () => setConfirm("archive"),
    },
    {
      label: "Eliminar produto",
      icon: Trash2,
      show: product.status === "draft" && canDelete && !hasVariants,
      onClick: () => setConfirm("delete"),
    },
  ];

  return (
    <>
      <TooltipProvider delayDuration={0}>
        {actions
          .filter((action) => action.show)
          .map(({ label, icon: Icon, onClick }) => (
            <Tooltip key={label}>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={label}
                  disabled={busy}
                  onClick={onClick}
                >
                  <Icon aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{label}</TooltipContent>
            </Tooltip>
          ))}
      </TooltipProvider>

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
    </>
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
