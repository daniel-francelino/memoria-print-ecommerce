import { createFileRoute } from "@tanstack/react-router";
import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { SlugBadge } from "@/components/shared/admin/slug-badge";
import { CategoryForm } from "@/components/erp/catalog/category-form";
import { CategoryStatusAction } from "@/components/erp/catalog/category-status-action";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getCategory } from "@/lib/erp/catalog/categories.functions";
import { activeStatusLabels } from "@/lib/erp/catalog/types";

export const Route = createFileRoute("/admin/_app/(erp)/categories/$categoryId")({
  head: adminHead("Categoria"),
  beforeLoad: ({ context }) => requireAction(context, Action.Categories.View),
  loader: ({ params }) => getCategory({ data: { id: params.categoryId } }),
  pendingComponent: () => <PageSkeleton />,
  component: CategoryPage,
});

function CategoryPage() {
  const result = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Categoria indisponível"
        message={result.message}
        backTo="/admin/categories"
        backLabel="Voltar às categorias"
      />
    );
  }

  const { category } = result;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <PageHeader
        title={category.name}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Categorias", to: "/admin/categories" },
          { label: category.name },
        ]}
        actions={
          <>
            <SlugBadge slug={category.slug} />
            <ActiveStatusBadge
              status={category.status}
              label={activeStatusLabels[category.status]}
            />
            <CategoryStatusAction category={category} />
          </>
        }
      />
      <CategoryForm
        category={category}
        attributes={category.attributes}
        readOnly={!can(auth, Action.Categories.Update)}
      />
    </div>
  );
}
