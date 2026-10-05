import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Archive, ArchiveRestore, Check, Tag, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { CollectionForm } from "@/components/catalog/collection-form";
import { ImageSlot } from "@/components/media/image-slot";
import { getCollectionCover, saveCollectionCover } from "@/lib/media/links.functions";
import { CollectionProductsPanel } from "@/components/catalog/collection-products-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import {
  deleteCollection,
  getCollection,
  setCollectionStatus,
} from "@/lib/catalog/collections.functions";
import {
  collectionStatusLabels,
  type Collection,
  type CollectionStatus,
} from "@/lib/catalog/types";

export const Route = createFileRoute("/admin/_app/collections/$collectionId")({
  head: adminHead("Coleção"),
  beforeLoad: ({ context }) => requireAction(context, "collections.view"),
  loader: async ({ params }) => ({
    collection: await getCollection({ data: { id: params.collectionId } }),
    cover: await getCollectionCover({ data: { collectionId: params.collectionId } }),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: CollectionPage,
});

function CollectionPage() {
  const { collection: result, cover } = Route.useLoaderData();
  const auth = useAuth();

  if (!result.ok) {
    return (
      <EmptyState
        title="Coleção indisponível"
        description={result.message}
        action={
          <Button asChild>
            <Link to="/admin/collections">Voltar às coleções</Link>
          </Button>
        }
      />
    );
  }

  const { collection, products } = result;
  const canSeeProducts = collection.productCount !== null;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8">
      {cover.ok ? (
        <ImageSlot
          key={collection.id}
          title="Capa da coleção"
          description=""
          image={cover.cover}
          canEdit={can(auth, "collections.update")}
          canPick={can(auth, "media.view")}
          variant="cover"
          onSave={(versionId, alt) =>
            saveCollectionCover({ data: { collectionId: collection.id, versionId, alt } })
          }
        />
      ) : null}
      <PageHeader
        title={collection.name}
        breadcrumbs={[
          { label: "Catálogo" },
          { label: "Coleções", to: "/admin/collections" },
          { label: collection.name },
        ]}
        actions={
          <>
            <Badge variant="outline" className="gap-1.5 font-mono text-xs">
              <Tag className="size-3" aria-hidden="true" />
              <span className="sr-only">Identificador: </span>
              {collection.slug}
            </Badge>
            {collection.status === "active" ? (
              <ActiveStatusBadge status="active" label={collectionStatusLabels.active} />
            ) : (
              <Badge variant="outline">{collectionStatusLabels[collection.status]}</Badge>
            )}
            <CollectionStatusActions collection={collection} />
          </>
        }
      />

      <CollectionForm collection={collection} readOnly={!can(auth, "collections.update")} />

      <CollectionProductsPanel
        collectionId={collection.id}
        collectionName={collection.name}
        collectionActive={collection.status === "active"}
        products={products}
        canSeeProducts={canSeeProducts}
        canAssign={can(auth, "collections.update") && can(auth, "products.update")}
      />
    </div>
  );
}

function CollectionStatusActions({ collection }: { collection: Collection }) {
  const auth = useAuth();
  const router = useRouter();
  const canUpdate = can(auth, "collections.update");
  const canDelete = can(auth, "collections.delete");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);

  const status = collection.status;
  if (!canDelete && !(status === "draft" && canUpdate)) return null;

  async function change(next: CollectionStatus, success: string) {
    setBusy(true);
    const res = await setCollectionStatus({ data: { id: collection.id, status: next } });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(success);
    await router.invalidate();
    return true;
  }

  async function remove() {
    setBusy(true);
    const res = await deleteCollection({ data: { id: collection.id } });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(`Coleção «${collection.name}» eliminada.`);
    await router.navigate({ to: "/admin/collections" });
    return true;
  }

  return (
    <>
      <TooltipProvider delayDuration={0}>
        {status === "draft" && canUpdate ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Ativar coleção"
                disabled={busy}
                onClick={() => void change("active", "Coleção ativada.")}
              >
                <Check aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Ativar coleção</TooltipContent>
          </Tooltip>
        ) : null}
        {canDelete && status === "archived" ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Reativar coleção"
                disabled={busy}
                onClick={() => void change("active", "Coleção reativada.")}
              >
                <ArchiveRestore aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reativar coleção</TooltipContent>
          </Tooltip>
        ) : null}
        {canDelete && status !== "archived" ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Arquivar coleção"
                disabled={busy}
                onClick={() => setConfirm("archive")}
              >
                <Archive aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Arquivar coleção</TooltipContent>
          </Tooltip>
        ) : null}
        {canDelete ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Eliminar coleção"
                disabled={busy}
                onClick={() => setConfirm("delete")}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Eliminar coleção</TooltipContent>
          </Tooltip>
        ) : null}
      </TooltipProvider>

      <ConfirmDialog
        open={confirm === "archive"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title="Arquivar coleção?"
        description={
          <p>
            A coleção «{collection.name}» deixa de aceitar novos produtos
            {collection.productCount
              ? `; os ${collection.productCount} produtos associados mantêm-se`
              : ""}
            .
          </p>
        }
        confirmLabel="Arquivar"
        onConfirm={() => change("archived", "Coleção arquivada.")}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        onOpenChange={(open) => !open && setConfirm(null)}
        destructive
        busy={busy}
        title="Eliminar coleção?"
        description={
          <p>
            A coleção «{collection.name}» será eliminada. Se tem produtos associados, não é possível
            eliminá-la: arquive-a.
          </p>
        }
        confirmLabel="Eliminar coleção"
        onConfirm={remove}
      />
    </>
  );
}
