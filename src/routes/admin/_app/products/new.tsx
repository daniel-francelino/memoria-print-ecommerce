import { createFileRoute } from "@tanstack/react-router";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ProductForm } from "@/components/catalog/product-form";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { listProductFormOptions } from "@/lib/catalog/products.functions";

export const Route = createFileRoute("/admin/_app/products/new")({
  head: adminHead("Novo produto"),
  beforeLoad: ({ context }) => requireAction(context, "products.create"),
  loader: () => listProductFormOptions(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: NewProductPage,
});

function NewProductPage() {
  const options = Route.useLoaderData();

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <PageHeader
        title="Novo produto"
        description="O produto nasce como rascunho. Depois acrescente as variações com SKU e preço."
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Produtos", to: "/admin/products" },
          { label: "Novo produto" },
        ]}
      />
      {options.ok ? (
        options.categories.length === 0 ? (
          <EmptyState
            title="Ainda não há categorias ativas"
            description="Crie uma categoria antes de criar o primeiro produto."
          />
        ) : (
          <ProductForm categories={options.categories} collections={options.collections} />
        )
      ) : (
        <EmptyState title="Não foi possível carregar o formulário" description={options.message} />
      )}
    </div>
  );
}
