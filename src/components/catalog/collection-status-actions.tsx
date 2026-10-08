import { useRouter } from "@tanstack/react-router";
import { Archive, ArchiveRestore, Check, Trash2 } from "lucide-react";

import { RecordActions } from "@/components/admin/record-actions";
import { collectionDeleteBlock } from "@/components/catalog/collection-columns";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { deleteCollection, setCollectionStatus } from "@/lib/catalog/collections.functions";
import type { Collection } from "@/lib/catalog/types";
import { CollectionStatus } from "@/lib/catalog/types";

/** Header buttons of a collection: activate, reactivate, archive and delete. */
export function CollectionStatusActions({ collection }: { collection: Collection }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const canUpdate = can(auth, "collections.update");
  const canDelete = can(auth, "collections.delete");
  const { status } = collection;

  const changeStatus = (next: CollectionStatus, success: string) =>
    action.run(() => setCollectionStatus({ data: { id: collection.id, status: next } }), {
      success,
      after: () => router.invalidate(),
    });

  return (
    <RecordActions
      busy={action.busy}
      actions={[
        {
          label: "Ativar coleção",
          icon: Check,
          show: status === CollectionStatus.Draft && canUpdate,
          run: () => changeStatus(CollectionStatus.Active, "Coleção ativada."),
        },
        {
          label: "Reativar coleção",
          icon: ArchiveRestore,
          show: status === CollectionStatus.Archived && canDelete,
          run: () => changeStatus(CollectionStatus.Active, "Coleção reativada."),
        },
        {
          label: "Arquivar coleção",
          icon: Archive,
          show: status !== CollectionStatus.Archived && canDelete,
          confirm: {
            title: "Arquivar coleção?",
            description: (
              <p>
                A coleção «{collection.name}» deixa de aceitar novos produtos
                {collection.productCount
                  ? `; os ${collection.productCount} produtos associados mantêm-se`
                  : ""}
                .
              </p>
            ),
            confirmLabel: "Arquivar",
            destructive: true,
          },
          run: () => changeStatus(CollectionStatus.Archived, "Coleção arquivada."),
        },
        {
          label: "Eliminar coleção",
          icon: Trash2,
          show: canDelete,
          blockedReason: collectionDeleteBlock(collection) ?? undefined,
          confirm: {
            title: "Eliminar coleção?",
            description: <p>A coleção «{collection.name}» será eliminada de forma definitiva.</p>,
            confirmLabel: "Eliminar coleção",
            destructive: true,
          },
          run: () =>
            action.run(() => deleteCollection({ data: { id: collection.id } }), {
              success: `Coleção «${collection.name}» eliminada.`,
              after: () => router.navigate({ to: "/admin/collections" }),
            }),
        },
      ]}
    />
  );
}
