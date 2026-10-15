import { useRouter } from "@tanstack/react-router";
import { Archive, ArchiveRestore, Check, Copy, PencilLine, Trash2 } from "lucide-react";
import { useState } from "react";

import { RecordActions } from "@/components/shared/admin/record-actions";
import { CloneProductDialog } from "@/components/erp/catalog/clone-product-dialog";
import { productDeleteBlock } from "@/components/erp/catalog/product-columns";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { deleteProduct, setProductStatus } from "@/lib/erp/catalog/products.functions";
import type { Product } from "@/lib/erp/catalog/types";
import { ProductStatus } from "@/lib/erp/catalog/types";

/** Header buttons of a product: activate, back to draft, reopen, archive and delete. */
export function ProductStatusActions({
  product,
  variantCount,
}: {
  product: Product;
  /** `null` when the user cannot see variations. */
  variantCount: number | null;
}) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const canUpdate = can(auth, "products.update");
  const canDelete = can(auth, "products.delete");
  const canCreate = can(auth, "products.create");
  const [cloning, setCloning] = useState(false);

  const changeStatus = (status: ProductStatus, success: string) =>
    action.run(() => setProductStatus({ data: { id: product.id, status } }), {
      success,
      after: () => router.invalidate(),
    });

  return (
    <>
      <RecordActions
        busy={action.busy}
        actions={[
          {
            label: "Clonar produto",
            icon: Copy,
            show: canCreate,
            run: () => {
              setCloning(true);
              return Promise.resolve(true);
            },
          },
          {
            label: "Ativar produto",
            icon: Check,
            show: product.status === ProductStatus.Draft && canUpdate,
            run: () => changeStatus(ProductStatus.Active, "Produto ativado."),
          },
          {
            label: "Voltar a rascunho",
            icon: PencilLine,
            show: product.status === ProductStatus.Active && canUpdate,
            run: () => changeStatus(ProductStatus.Draft, "Produto voltou a rascunho."),
          },
          {
            label: "Reabrir como rascunho",
            icon: ArchiveRestore,
            show: product.status === ProductStatus.Archived && canDelete,
            run: () => changeStatus(ProductStatus.Draft, "Produto reaberto como rascunho."),
          },
          {
            label: "Arquivar produto",
            icon: Archive,
            show: product.status !== ProductStatus.Archived && canDelete,
            confirm: {
              title: "Arquivar produto?",
              description: (
                <p>
                  «{product.name}» deixa de aceitar novas vendas e encomendas. As operações
                  existentes mantêm-se consultáveis.
                </p>
              ),
              confirmLabel: "Arquivar",
              destructive: true,
            },
            run: () => changeStatus(ProductStatus.Archived, "Produto arquivado."),
          },
          {
            label: "Excluir produto",
            icon: Trash2,
            show: canDelete,
            blockedReason:
              productDeleteBlock({ status: product.status, variantCount }) ?? undefined,
            confirm: {
              title: "Excluir produto?",
              description: <p>O rascunho «{product.name}» será excluído de forma definitiva.</p>,
              confirmLabel: "Excluir produto",
              destructive: true,
            },
            run: () =>
              action.run(() => deleteProduct({ data: { id: product.id } }), {
                success: `Produto «${product.name}» excluído.`,
                after: () => router.navigate({ to: "/admin/products" }),
              }),
          },
        ]}
      />
      <CloneProductDialog
        product={cloning ? { id: product.id, name: product.name } : null}
        onClose={() => setCloning(false)}
      />
    </>
  );
}
