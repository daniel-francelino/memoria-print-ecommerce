import { createFileRoute } from "@tanstack/react-router";

import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { PageHeader } from "@/components/admin/page-header";
import { RecordUnavailable } from "@/components/admin/record-unavailable";
import { PageSkeleton } from "@/components/admin/skeletons";
import { SlugBadge } from "@/components/admin/slug-badge";
import { CategoryForm } from "@/components/catalog/category-form";
import { CategoryStatusAction } from "@/components/catalog/category-status-action";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { getCategory } from "@/lib/catalog/categories.functions";
import { activeStatusLabels } from "@/lib/catalog/types";

export const Route = createFileRoute("/admin/_app/categories/$categoryId")({
  head: adminHead("Categoria"),
  beforeLoad: ({ context }) => requireAction(context, "categories.view"),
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
        readOnly={!can(auth, "categories.update")}
      />
    </div>
  );
}
