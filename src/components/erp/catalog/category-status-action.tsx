import { useRouter } from "@tanstack/react-router";
import { CircleCheck, CircleOff } from "lucide-react";

import { RecordActions } from "@/components/shared/admin/record-actions";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { setCategoryStatus } from "@/lib/erp/catalog/categories.functions";
import type { CategoryDetail } from "@/lib/erp/catalog/types";
import { ActiveStatus } from "@/lib/erp/catalog/types";

/** Header button to inactivate / reactivate a category, with its confirmation. */
export function CategoryStatusAction({ category }: { category: CategoryDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const inactive = category.status === ActiveStatus.Inactive;
  const existing = category.productCount
    ? `Os ${category.productCount} produtos existentes mantêm-se.`
    : "Os produtos existentes mantêm-se.";

  return (
    <RecordActions
      busy={action.busy}
      actions={[
        {
          label: inactive ? "Reativar categoria" : "Inativar categoria",
          icon: inactive ? CircleCheck : CircleOff,
          show: can(auth, "categories.update"),
          confirm: {
            title: inactive ? "Reativar categoria?" : "Inativar categoria?",
            description: (
              <p>
                {inactive
                  ? `A categoria «${category.name}» volta a estar disponível para novos produtos.`
                  : `A categoria «${category.name}» deixa de aparecer ao criar produtos. ${existing}`}
              </p>
            ),
            confirmLabel: inactive ? "Reativar" : "Inativar",
            destructive: !inactive,
          },
          run: () =>
            action.run(
              () =>
                setCategoryStatus({
                  data: {
                    id: category.id,
                    status: inactive ? ActiveStatus.Active : ActiveStatus.Inactive,
                  },
                }),
              {
                success: inactive ? "Categoria reativada." : "Categoria inativada.",
                failure:
                  "Não foi possível alterar o estado. Verifique sua conexão e tente novamente.",
                after: () => router.invalidate(),
              },
            ),
        },
      ]}
    />
  );
}
