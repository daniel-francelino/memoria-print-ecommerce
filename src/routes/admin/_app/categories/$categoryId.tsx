import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { CircleCheck, CircleOff, Tag } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/admin/empty-state";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { AttributesPanel } from "@/components/catalog/attributes-panel";
import { CategoryForm } from "@/components/catalog/category-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { getCategory, setCategoryStatus } from "@/lib/catalog/categories.functions";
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
            <Badge variant="outline" className="gap-1.5 font-mono text-xs">
              <Tag className="size-3" aria-hidden="true" />
              <span className="sr-only">Identificador: </span>
              {category.slug}
            </Badge>
            <ActiveStatusBadge
              status={category.status}
              label={activeStatusLabels[category.status]}
            />
            <CategoryStatusAction category={category} />
          </>
        }
      />

      <CategoryDetails category={category} />
    </div>
  );
}

function CategoryDetails({ category }: { category: CategoryDetail }) {
  const auth = useAuth();
  const canUpdate = can(auth, "categories.update");

  return (
    <div className="space-y-8">
      <CategoryForm category={category} readOnly={!canUpdate} />
      <AttributesPanel
        categoryId={category.id}
        attributes={category.attributes}
        canEdit={canUpdate}
      />
    </div>
  );
}

function CategoryStatusAction({ category }: { category: CategoryDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const inactive = category.status === "inactive";
  const label = inactive ? "Reativar categoria" : "Inativar categoria";

  if (!can(auth, "categories.update")) return null;

  async function changeStatus() {
    setBusy(true);
    try {
      const result = await setCategoryStatus({
        data: { id: category.id, status: inactive ? "active" : "inactive" },
      });
      if (!result.ok) {
        toast.error(result.message);
        return false;
      }
      toast.success(inactive ? "Categoria reativada." : "Categoria inativada.");
      await router.invalidate();
      return true;
    } catch {
      toast.error("Não foi possível alterar o estado. Verifique a ligação e tente novamente.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              aria-label={label}
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              {inactive ? <CircleCheck aria-hidden="true" /> : <CircleOff aria-hidden="true" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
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
    </>
  );
}
