import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { VariantForm } from "@/components/catalog/variant-form";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { listProductsForVariants } from "@/lib/catalog/variants.functions";

export const Route = createFileRoute("/admin/_app/variants/new")({
  head: adminHead("Nova variação"),
  validateSearch: z.object({ productId: z.string().uuid().optional().catch(undefined) }),
  beforeLoad: ({ context }) => requireAction(context, "variants.create"),
  loader: () => listProductsForVariants(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: NewVariantPage,
});

function NewVariantPage() {
  const products = Route.useLoaderData();
  const { productId } = Route.useSearch();
  const auth = useAuth();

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
      {products.ok ? (
        products.products.length === 0 ? (
          <EmptyState
            title="Ainda não há produtos"
            description="Crie primeiro um produto; as variações pertencem sempre a um produto."
          />
        ) : (
          <VariantForm
            productId={productId}
            products={products.products}
            canEdit
            canEditPrice={can(auth, "prices.update")}
            canSeeCost={can(auth, "costs.view") && can(auth, "prices.update")}
            canEditCost={can(auth, "costs.view") && can(auth, "prices.update")}
          />
        )
      ) : (
        <EmptyState title="Não foi possível carregar o formulário" description={products.message} />
      )}
    </div>
  );
}
