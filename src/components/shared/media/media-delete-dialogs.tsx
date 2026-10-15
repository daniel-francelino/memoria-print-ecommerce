import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  cleanupAbandonedUploads,
  deleteMedia,
  deleteMediaFolder,
} from "@/lib/shared/media/media.functions";
import type { MediaFolder } from "@/lib/shared/media/types";
import { invalid } from "@/lib/shared/server-utils";

/** Deletes files for good (those in use are kept) and says how many went and how many stayed. */
export function DeleteMediaDialog({
  ids,
  onClose,
  onDeleted,
}: {
  /** The files to delete; `null` keeps the dialog closed. */
  ids: string[] | null;
  onClose: () => void;
  /** Runs after some were deleted: refresh and drop them from the selection. */
  onDeleted: (removed: string[]) => void | Promise<void>;
}) {
  const deletion = useServerAction();
  return (
    <ConfirmDialog
      open={ids !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      destructive
      busy={deletion.busy}
      title={
        (ids?.length ?? 0) === 1 ? "Excluir 1 arquivo?" : `Excluir ${ids?.length ?? 0} arquivos?`
      }
      description={
        <p>
          Os arquivos e todas as suas versões são excluídos do armazenamento de forma definitiva, e
          saem das pastas virtuais. Os que estão sendo usados em produtos, coleções ou variações não
          são excluídos. Os links de compartilhamento que os incluíam deixam de os mostrar.
        </p>
      }
      confirmLabel="Excluir"
      onConfirm={() => {
        // The ids that went, for the selection: `after` receives no result.
        let removed: string[] = [];
        return deletion.run(
          async () => {
            removed = [];
            let blocked = 0;
            for (const id of ids ?? []) {
              const result = await deleteMedia({ data: { id } });
              if (result.ok) removed.push(id);
              else blocked += 1;
            }
            return removed.length > 0
              ? { ok: true as const, count: removed.length, blocked }
              : invalid(
                  "Não foi possível excluir: os arquivos estão sendo usados ou ocorreu um erro.",
                );
          },
          {
            success: (result) =>
              `${result.count === 1 ? "1 arquivo excluído" : `${result.count} arquivos excluídos`}${result.blocked > 0 ? `; ${result.blocked} em uso ou com erro, mantidos` : ""}.`,
            after: () => onDeleted(removed),
          },
        );
      }}
    />
  );
}

/** Removes the temporary files of uploads nobody finished. */
export function CleanupUploadsDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void | Promise<void>;
}) {
  const cleanup = useServerAction();
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      destructive
      busy={cleanup.busy}
      title="Limpar uploads abandonados?"
      description="Os arquivos temporários que não foram associados a um registro serão removidos."
      confirmLabel="Limpar uploads"
      onConfirm={() =>
        cleanup.run(() => cleanupAbandonedUploads(), {
          success: (result) =>
            result.removed === 0
              ? "Não há uploads abandonados."
              : `${result.removed} uploads abandonados removidos.`,
          failure: "Não foi possível limpar os uploads abandonados. Tente novamente.",
          ...(onDone ? { after: onDone } : {}),
        })
      }
    />
  );
}

/** Deletes an empty folder (the files are never deleted with it). */
export function RemoveMediaFolderDialog({
  folder,
  onClose,
  onDone,
}: {
  folder: MediaFolder | null;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const removal = useServerAction();
  return (
    <ConfirmDialog
      open={folder !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      destructive
      busy={removal.busy}
      title="Excluir pasta?"
      description={`A pasta «${folder?.name ?? ""}» é excluída. Só é possível se estiver vazia; os arquivos nunca se apagam com a pasta.`}
      confirmLabel="Excluir pasta"
      onConfirm={() =>
        folder
          ? removal.run(() => deleteMediaFolder({ data: { id: folder.id } }), {
              success: `Pasta «${folder.name}» excluída.`,
              after: onDone,
            })
          : false
      }
    />
  );
}
