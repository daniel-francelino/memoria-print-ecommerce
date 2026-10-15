import { useRouter } from "@tanstack/react-router";
import { CircleCheck, CircleOff, Trash2 } from "lucide-react";

import { RecordActions } from "@/components/shared/admin/record-actions";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import type { Variant } from "@/lib/erp/catalog/types";
import { deleteVariant, setVariantStatus } from "@/lib/erp/catalog/variants.functions";
import { ActiveStatus } from "@/lib/erp/catalog/types";

/** Header buttons of a variation: inactivate / reactivate and delete. */
export function VariantStatusActions({ variant }: { variant: Variant }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const canDelete = can(auth, "variants.delete");
  const inactive = variant.status === ActiveStatus.Inactive;

  return (
    <RecordActions
      busy={action.busy}
      actions={[
        {
          label: inactive ? "Reativar variação" : "Inativar variação",
          icon: inactive ? CircleCheck : CircleOff,
          show: canDelete,
          confirm: {
            title: inactive ? "Reativar variação?" : "Inativar variação?",
            description: (
              <p>
                {inactive
                  ? `A variação ${variant.sku} volta a poder ser vendida.`
                  : `A variação ${variant.sku} deixa de aceitar novas vendas e encomendas. O histórico mantém-se.`}
              </p>
            ),
            confirmLabel: inactive ? "Reativar" : "Inativar",
            destructive: !inactive,
          },
          run: () =>
            action.run(
              () =>
                setVariantStatus({
                  data: {
                    id: variant.id,
                    status: inactive ? ActiveStatus.Active : ActiveStatus.Inactive,
                  },
                }),
              {
                success: inactive ? "Variação reativada." : "Variação inativada.",
                after: () => router.invalidate(),
              },
            ),
        },
        {
          label: "Excluir variação",
          icon: Trash2,
          show: canDelete,
          confirm: {
            title: "Excluir variação?",
            description: (
              <p>
                A variação {variant.sku} será excluída de forma definitiva. Se já tem histórico
                (estoque ou encomendas), não é possível eliminá-la: inative-a.
              </p>
            ),
            confirmLabel: "Excluir variação",
            destructive: true,
          },
          run: () =>
            action.run(() => deleteVariant({ data: { id: variant.id } }), {
              success: `Variação ${variant.sku} excluída.`,
              after: () => router.navigate({ to: "/admin/variants" }),
            }),
        },
      ]}
    />
  );
}
