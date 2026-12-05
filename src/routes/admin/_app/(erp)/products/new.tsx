import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ResultGate } from "@/components/shared/admin/result-gate";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { ProductForm } from "@/components/erp/catalog/product-form";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { listProductFormOptions } from "@/lib/erp/catalog/products.functions";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/products/new")({
  head: adminHead("Novo produto"),
  beforeLoad: ({ context }) => requireAction(context, Action.Products.Create),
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
      <ResultGate
        result={options}
        isEmpty={(data) => data.categories.length === 0}
        empty={{
          title: "Ainda não há categorias ativas",
          description: "Crie uma categoria antes de criar o primeiro produto.",
        }}
      >
        {(data) => <ProductForm categories={data.categories} collections={data.collections} />}
      </ResultGate>
    </div>
  );
}
