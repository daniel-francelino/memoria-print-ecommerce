import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ResultGate } from "@/components/shared/admin/result-gate";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { VariantForm } from "@/components/erp/catalog/variant-form";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { variantMoneyAccess } from "@/lib/erp/catalog/variant-permissions";
import { listProductsForVariants } from "@/lib/erp/catalog/variants.functions";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/variants/new")({
  head: adminHead("Nova variação"),
  validateSearch: z.object({ productId: z.string().uuid().optional().catch(undefined) }),
  beforeLoad: ({ context }) => requireAction(context, Action.Variants.Create),
  loader: () => listProductsForVariants(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: NewVariantPage,
});

function NewVariantPage() {
  const products = Route.useLoaderData();
  const { productId } = Route.useSearch();
  const { canEditPrice, canEditCost } = variantMoneyAccess(useAuth());

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <PageHeader
        title="Nova variação"
        description="Escolha o produto, as opções e defina o SKU e o preço."
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Variações", to: "/admin/variants" },
          { label: "Nova variação" },
        ]}
      />
      <ResultGate
        result={products}
        isEmpty={(data) => data.products.length === 0}
        empty={{
          title: "Ainda não há produtos",
          description: "Crie primeiro um produto; as variações pertencem sempre a um produto.",
        }}
      >
        {(data) => (
          <VariantForm
            productId={productId}
            products={data.products}
            canEdit
            canEditPrice={canEditPrice}
            canSeeCost={canEditCost}
            canEditCost={canEditCost}
          />
        )}
      </ResultGate>
    </div>
  );
}
