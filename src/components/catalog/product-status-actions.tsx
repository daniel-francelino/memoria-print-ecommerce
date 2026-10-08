import { useRouter } from "@tanstack/react-router";
import { Archive, ArchiveRestore, Check, Copy, PencilLine, Trash2 } from "lucide-react";
import { useState } from "react";

import { RecordActions } from "@/components/admin/record-actions";
import { CloneProductDialog } from "@/components/catalog/clone-product-dialog";
import { productDeleteBlock } from "@/components/catalog/product-columns";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { useAuth } from "@/lib/auth/use-auth";
import { deleteProduct, setProductStatus } from "@/lib/catalog/products.functions";
import type { Product } from "@/lib/catalog/types";
import { ProductStatus } from "@/lib/catalog/types";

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
            label: "Eliminar produto",
            icon: Trash2,
            show: canDelete,
            blockedReason:
              productDeleteBlock({ status: product.status, variantCount }) ?? undefined,
            confirm: {
              title: "Eliminar produto?",
              description: <p>O rascunho «{product.name}» será eliminado de forma definitiva.</p>,
              confirmLabel: "Eliminar produto",
              destructive: true,
            },
            run: () =>
              action.run(() => deleteProduct({ data: { id: product.id } }), {
                success: `Produto «${product.name}» eliminado.`,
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
