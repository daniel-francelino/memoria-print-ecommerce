import { useRouter } from "@tanstack/react-router";
import { Check, CircleOff, Trash2 } from "lucide-react";

import { RecordActions } from "@/components/shared/admin/record-actions";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { deleteSupplier, setSupplierStatus } from "@/lib/erp/purchases/suppliers.functions";
import type { Supplier } from "@/lib/erp/purchases/types";
import { SupplierStatus } from "@/lib/erp/purchases/types";

/** Header buttons of a supplier: make it inactive or active again, and delete it. */
export function SupplierStatusActions({ supplier }: { supplier: Supplier }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const allowed = can(auth, "supply.manage");
  const inactive = supplier.status === SupplierStatus.Inactive;

  return (
    <RecordActions
      busy={action.busy}
      actions={[
        {
          label: "Reativar fornecedor",
          icon: Check,
          show: inactive && allowed,
          run: () =>
            action.run(() => setSupplierStatus({ data: { id: supplier.id, status: "active" } }), {
              success: "Fornecedor reativado.",
              after: () => router.invalidate(),
            }),
        },
        {
          label: "Inativar fornecedor",
          icon: CircleOff,
          show: !inactive && allowed,
          confirm: {
            title: "Inativar fornecedor?",
            description: (
              <p>
                «{supplier.name}» deixa de aparecer em compras novas. As compras e despesas já
                registradas mantêm-se.
              </p>
            ),
            confirmLabel: "Inativar",
            destructive: true,
          },
          run: () =>
            action.run(() => setSupplierStatus({ data: { id: supplier.id, status: "inactive" } }), {
              success: "Fornecedor inativado.",
              after: () => router.invalidate(),
            }),
        },
        {
          label: "Excluir fornecedor",
          icon: Trash2,
          show: allowed,
          confirm: {
            title: "Excluir fornecedor?",
            description: (
              <p>
                A ficha de «{supplier.name}» será excluída de forma definitiva. Só é possível sem
                compras nem despesas; caso contrário, inative-a.
              </p>
            ),
            confirmLabel: "Excluir fornecedor",
            destructive: true,
          },
          run: () =>
            action.run(() => deleteSupplier({ data: { id: supplier.id } }), {
              success: `Fornecedor «${supplier.name}» excluído.`,
              after: () => router.navigate({ to: "/admin/suppliers" }),
            }),
        },
      ]}
    />
  );
}
