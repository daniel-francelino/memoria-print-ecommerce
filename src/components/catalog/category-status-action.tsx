import { useRouter } from "@tanstack/react-router";
import { CircleCheck, CircleOff } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { IconButton } from "@/components/admin/icon-button";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { setCategoryStatus } from "@/lib/catalog/categories.functions";
import type { CategoryDetail } from "@/lib/catalog/types";

/** Header button to inactivate / reactivate a category, with its confirmation. */
export function CategoryStatusAction({ category }: { category: CategoryDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const [confirm, setConfirm] = useState(false);
  const inactive = category.status === "inactive";

  if (!can(auth, "categories.update")) return null;

  const existing = category.productCount
    ? `Os ${category.productCount} produtos existentes mantêm-se.`
    : "Os produtos existentes mantêm-se.";

  return (
    <>
      <IconButton
        variant="outline"
        label={inactive ? "Reativar categoria" : "Inativar categoria"}
        icon={inactive ? CircleCheck : CircleOff}
        disabled={action.busy}
        onClick={() => setConfirm(true)}
      />
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        destructive={!inactive}
        busy={action.busy}
        title={inactive ? "Reativar categoria?" : "Inativar categoria?"}
        description={
          <p>
            {inactive
              ? `A categoria «${category.name}» volta a estar disponível para novos produtos.`
              : `A categoria «${category.name}» deixa de aparecer ao criar produtos. ${existing}`}
          </p>
        }
        confirmLabel={inactive ? "Reativar" : "Inativar"}
        onConfirm={() =>
          action.run(
            () =>
              setCategoryStatus({
                data: { id: category.id, status: inactive ? "active" : "inactive" },
              }),
            {
              success: inactive ? "Categoria reativada." : "Categoria inativada.",
              failure: "Não foi possível alterar o estado. Verifique a ligação e tente novamente.",
              after: () => router.invalidate(),
            },
          )
        }
      />
    </>
  );
}
