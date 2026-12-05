import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { CategoryForm } from "@/components/erp/catalog/category-form";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(erp)/categories/new")({
  head: adminHead("Nova categoria"),
  beforeLoad: ({ context }) => requireAction(context, Action.Categories.Create),
  component: NewCategoryPage,
});

function NewCategoryPage() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <PageHeader
        title="Nova categoria"
        description="Dê um nome ao tipo de objeto. Depois acrescenta os atributos e as opções."
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Categorias", to: "/admin/categories" },
          { label: "Nova categoria" },
        ]}
      />
      <CategoryForm />
    </div>
  );
}
