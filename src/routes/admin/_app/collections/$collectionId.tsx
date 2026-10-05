import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Tag } from "lucide-react";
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
    <div className="mx-auto w-full max-w-3xl space-y-8">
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
          </>
        }
      />

      <CollectionForm collection={collection} readOnly={!can(auth, "collections.update")} />

      {cover.ok ? (
        <ImageSlot
          key={collection.id}
          title="Capa"
          description="A imagem que representa a coleção. Pode ser uma imagem já usada noutros sítios."
          image={cover.cover}
          canEdit={can(auth, "collections.update")}
          canPick={can(auth, "media.view")}
          onSave={(versionId, alt) =>
            saveCollectionCover({ data: { collectionId: collection.id, versionId, alt } })
          }
        />
      ) : null}

      <CollectionProductsPanel
        collectionId={collection.id}
        collectionName={collection.name}
        collectionActive={collection.status === "active"}
        products={products}
        canSeeProducts={canSeeProducts}
        canAssign={can(auth, "collections.update") && can(auth, "products.update")}
      />

      <CollectionStatusPanel collection={collection} />
    </div>
  );
}

function CollectionStatusPanel({ collection }: { collection: Collection }) {
  const auth = useAuth();
  const router = useRouter();
  const canUpdate = can(auth, "collections.update");
  const canDelete = can(auth, "collections.delete");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);

  const status = collection.status;
  const nothing = !canUpdate && !canDelete;
  if (nothing) return null;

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
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-xl text-foreground">Estado da coleção</h2>
      <p className="text-sm text-muted-foreground">
        {status === "draft"
          ? "Em rascunho: ainda não aparece ao escolher a coleção de um produto."
          : status === "active"
            ? "Ativa: disponível ao escolher a coleção de um produto."
            : "Arquivada: não aceita novos produtos. Os produtos que já tem mantêm-se."}
      </p>
      <div className="flex flex-wrap gap-2">
        {status === "draft" && canUpdate ? (
          <Button disabled={busy} onClick={() => void change("active", "Coleção ativada.")}>
            Ativar coleção
          </Button>
        ) : null}
        {status === "archived" && canDelete ? (
          <Button disabled={busy} onClick={() => void change("active", "Coleção reativada.")}>
            Reativar coleção
          </Button>
        ) : null}
        {status !== "archived" && canDelete ? (
          <Button variant="outline" disabled={busy} onClick={() => setConfirm("archive")}>
            Arquivar coleção
          </Button>
        ) : null}
        {canDelete ? (
          <Button variant="outline" disabled={busy} onClick={() => setConfirm("delete")}>
            Eliminar coleção
          </Button>
        ) : null}
      </div>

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
    </section>
  );
}
