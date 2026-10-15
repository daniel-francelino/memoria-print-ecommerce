import { useRouter } from "@tanstack/react-router";
import { Archive, ArchiveRestore, Trash2 } from "lucide-react";

import { RecordActions } from "@/components/shared/admin/record-actions";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { deleteCustomer, setCustomerStatus } from "@/lib/erp/customers/customers.functions";
import type { Customer } from "@/lib/erp/customers/types";
import { CustomerStatus } from "@/lib/erp/customers/types";

/** Header buttons of a customer: archive or reactivate the record, and delete it. */
export function CustomerStatusActions({ customer }: { customer: Customer }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const canUpdate = can(auth, "customers.update");
  const canDelete = can(auth, "customers.delete");
  const archived = customer.status === CustomerStatus.Archived;

  return (
    <RecordActions
      busy={action.busy}
      actions={[
        {
          label: "Reativar cliente",
          icon: ArchiveRestore,
          show: archived && canUpdate,
          run: () =>
            action.run(
              () => setCustomerStatus({ data: { id: customer.id, status: CustomerStatus.Active } }),
              {
                success: "Cliente reativado.",
                after: () => router.invalidate(),
              },
            ),
        },
        {
          label: "Arquivar cliente",
          icon: Archive,
          show: !archived && canDelete,
          confirm: {
            title: "Arquivar cliente?",
            description: (
              <p>
                «{customer.name}» deixa de aparecer ao escolher um cliente. O histórico mantém-se e
                as encomendas em andamento continuam acessíveis. Não apaga nem anonimiza dados
                pessoais.
              </p>
            ),
            confirmLabel: "Arquivar",
            destructive: true,
          },
          run: () =>
            action.run(
              () =>
                setCustomerStatus({ data: { id: customer.id, status: CustomerStatus.Archived } }),
              {
                success: "Cliente arquivado.",
                after: () => router.invalidate(),
              },
            ),
        },
        {
          label: "Excluir cliente",
          icon: Trash2,
          show: canDelete,
          confirm: {
            title: "Excluir cliente?",
            description: (
              <p>
                A ficha de «{customer.name}» será excluída de forma definitiva. Só é possível se não
                tiver encomendas ou outras referências; caso contrário, arquive-a.
              </p>
            ),
            confirmLabel: "Excluir cliente",
            destructive: true,
          },
          run: () =>
            action.run(() => deleteCustomer({ data: { id: customer.id } }), {
              success: `Cliente «${customer.name}» excluído.`,
              after: () => router.navigate({ to: "/admin/customers" }),
            }),
        },
      ]}
    />
  );
}
