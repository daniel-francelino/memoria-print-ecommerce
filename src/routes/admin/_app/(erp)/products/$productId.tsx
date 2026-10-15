import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/shared/admin/page-header";
import { ProductStatusBadge } from "@/components/erp/catalog/product-status-badge";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { ProductForm } from "@/components/erp/catalog/product-form";
import { ProductReadinessChecklist } from "@/components/erp/catalog/product-readiness-checklist";
import { ProductStatusActions } from "@/components/erp/catalog/product-status-actions";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getProduct, listProductFormOptions } from "@/lib/erp/catalog/products.functions";
import { variantMoneyAccess } from "@/lib/erp/catalog/variant-permissions";
import { listVariants } from "@/lib/erp/catalog/variants.functions";
import { getProductGallery } from "@/lib/erp/catalog/media-links.functions";
import { ALL } from "@/lib/shared/enums";
import { ProductStatus } from "@/lib/erp/catalog/types";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Route = createFileRoute("/admin/_app/(erp)/products/$productId")({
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
            status: ALL,
            supply: ALL,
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
      <RecordUnavailable
        title="Produto indisponível"
        message={result.message}
        backTo="/admin/products"
        backLabel="Voltar aos produtos"
      />
    );
  }

  const { product, variantCount } = result;
  const canUpdate = can(auth, "products.update");
  // Without variants.view we cannot tell whether there are variations: stay on the safe side.
  const hasVariants = variantCount === null || variantCount > 0;
  // The category and the attributes depend on the variations: only drafts without them can move.
  const categoryLocked = product.status !== ProductStatus.Draft || hasVariants;
  const warnings = [
    product.category && product.category.status !== "active"
      ? `A categoria «${product.category.name}» está inativa. O produto continua a funcionar, mas a categoria não aparece mais ao criar novos produtos.`
      : null,
    product.collection && product.collection.status !== "active"
      ? `A coleção «${product.collection.name}» não está mais ativa (${product.collection.status === "archived" ? "arquivada" : "em rascunho"}).`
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
            <ProductStatusActions product={product} variantCount={variantCount} />
          </>
        }
      />

      {product.status === ProductStatus.Draft && canUpdate && variants?.ok ? (
        <ProductReadinessChecklist variants={variants.rows} />
      ) : null}

      {warnings.length > 0 ? (
        <SectionCard padding="sm" as="div" className="space-y-1 text-sm"
          role="status"
         
        >
          <p className="font-medium text-foreground">Atenção</p>
          {warnings.map((warning) => (
            <p key={warning} className="text-muted-foreground">
              {warning}
            </p>
          ))}
        </SectionCard>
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
            ? { initial: gallery.images, canEdit: canUpdate, canPick: can(auth, "media.view") }
            : undefined
        }
        variants={
          variants?.ok
            ? {
                rows: variants.rows,
                addAllowed: product.status !== ProductStatus.Archived,
                permissions: {
                  canCreate: can(auth, "variants.create"),
                  canManage: can(auth, "variants.delete"),
                  canSeeCost: can(auth, "costs.view"),
                  ...variantMoneyAccess(auth),
                },
              }
            : undefined
        }
      />
    </div>
  );
}
