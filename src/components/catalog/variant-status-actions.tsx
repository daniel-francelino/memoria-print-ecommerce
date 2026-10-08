import { useRouter } from "@tanstack/react-router";
import { CircleCheck, CircleOff, Trash2 } from "lucide-react";

import { RecordActions } from "@/components/admin/record-actions";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import type { Variant } from "@/lib/catalog/types";
import { deleteVariant, setVariantStatus } from "@/lib/catalog/variants.functions";
import { ActiveStatus } from "@/lib/catalog/types";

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
          label: "Eliminar variação",
          icon: Trash2,
          show: canDelete,
          confirm: {
            title: "Eliminar variação?",
            description: (
              <p>
                A variação {variant.sku} será eliminada de forma definitiva. Se já tem histórico
                (stock ou encomendas), não é possível eliminá-la: inative-a.
              </p>
            ),
            confirmLabel: "Eliminar variação",
            destructive: true,
          },
          run: () =>
            action.run(() => deleteVariant({ data: { id: variant.id } }), {
              success: `Variação ${variant.sku} eliminada.`,
              after: () => router.navigate({ to: "/admin/variants" }),
            }),
        },
      ]}
    />
  );
}
