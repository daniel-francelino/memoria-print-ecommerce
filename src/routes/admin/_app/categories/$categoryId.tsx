import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { AttributesPanel } from "@/components/catalog/attributes-panel";
import { CategoryForm } from "@/components/catalog/category-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { deleteCategory, getCategory, setCategoryStatus } from "@/lib/catalog/categories.functions";
import { activeStatusLabels, type CategoryDetail } from "@/lib/catalog/types";

export const Route = createFileRoute("/admin/_app/categories/$categoryId")({
  head: adminHead("Categoria"),
  beforeLoad: ({ context }) => requireAction(context, "categories.view"),
  loader: ({ params }) => getCategory({ data: { id: params.categoryId } }),
  pendingComponent: () => <PageSkeleton />,
  component: CategoryPage,
});

function CategoryPage() {
  const result = Route.useLoaderData();

  if (!result.ok) {
    return (
      <EmptyState
        title="Categoria indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/categories">Voltar às categorias</Link>
          </Button>
        }
      />
    );
  }

  const { category } = result;
  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader
        title={category.name}
        description={`Identificador: ${category.slug}`}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Categorias", to: "/admin/categories" },
          { label: category.name },
        ]}
        actions={<Badge variant="outline">{activeStatusLabels[category.status]}</Badge>}
      />

      <CategoryDetails category={category} />
    </div>
  );
}

function CategoryDetails({ category }: { category: CategoryDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const canUpdate = can(auth, "categories.update");
  const canDelete = can(auth, "categories.delete");
  const inactive = category.status === "inactive";

  const [confirm, setConfirm] = useState<"status" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);

  async function changeStatus() {
    setBusy(true);
    const res = await setCategoryStatus({
      data: { id: category.id, status: inactive ? "active" : "inactive" },
    });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(inactive ? "Categoria reativada." : "Categoria inativada.");
    await router.invalidate();
    return true;
  }

  async function remove() {
    setBusy(true);
    const res = await deleteCategory({ data: { id: category.id } });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(`Categoria «${category.name}» eliminada.`);
    await router.navigate({ to: "/admin/categories" });
    return true;
  }

  return (
    <>
      <CategoryForm category={category} readOnly={!canUpdate} />

      <AttributesPanel
        categoryId={category.id}
        attributes={category.attributes}
        canEdit={canUpdate}
      />

      {canDelete ? (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
          <h2 className="font-display text-xl text-foreground">Estado da categoria</h2>
          <p className="text-sm text-muted-foreground">
            {inactive
              ? "Esta categoria está inativa: não aparece ao criar novos produtos."
              : "Inativar impede novos produtos nesta categoria; os produtos existentes continuam a funcionar."}
            {category.productCount !== null
              ? ` Tem ${category.productCount === 1 ? "1 produto" : `${category.productCount} produtos`}.`
              : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setConfirm("status")}>
              {inactive ? "Reativar categoria" : "Inativar categoria"}
            </Button>
            <Button variant="outline" onClick={() => setConfirm("delete")}>
              Eliminar categoria
            </Button>
          </div>
        </section>
      ) : null}

      <ConfirmDialog
        open={confirm === "status"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive={!inactive}
        busy={busy}
        title={inactive ? "Reativar categoria?" : "Inativar categoria?"}
        description={
          <p>
            {inactive
              ? `A categoria «${category.name}» volta a estar disponível para novos produtos.`
              : `A categoria «${category.name}» deixa de aparecer ao criar produtos. ${
                  category.productCount
                    ? `Os ${category.productCount} produtos existentes mantêm-se.`
                    : "Os produtos existentes mantêm-se."
                }`}
          </p>
        }
        confirmLabel={inactive ? "Reativar" : "Inativar"}
        onConfirm={changeStatus}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title="Eliminar categoria?"
        description={
          <p>
            A categoria «{category.name}» e os seus atributos serão eliminados. Se já tem produtos,
            não é possível eliminá-la: inative-a.
          </p>
        }
        confirmLabel="Eliminar categoria"
        onConfirm={remove}
      />
    </>
  );
}
