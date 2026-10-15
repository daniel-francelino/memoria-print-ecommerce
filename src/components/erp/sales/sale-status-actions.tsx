import { useRouter } from "@tanstack/react-router";
import { Ban, Undo2 } from "lucide-react";
import { useState } from "react";

import { RecordActions } from "@/components/shared/admin/record-actions";
import { SaleReturnDialog, SaleVoidDialog } from "@/components/erp/sales/sale-dialogs";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import type { SaleDetail } from "@/lib/erp/sales/types";
import { SaleStatus } from "@/lib/erp/sales/types";

/** Header buttons of a confirmed sale: register a return, and void it (both ask for a reason). */
export function SaleStatusActions({ sale }: { sale: SaleDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const [returning, setReturning] = useState(false);
  const [voiding, setVoiding] = useState(false);

  const returnable = sale.items.some((item) => item.quantity - item.returned > 0);
  const canVoid = sale.status === SaleStatus.Confirmed && can(auth, "sales.void");
  const ref = { id: sale.id, number: sale.number };

  return (
    <>
      <RecordActions
        busy={false}
        actions={[
          {
            label: "Registrar devolução",
            icon: Undo2,
            show: canVoid && returnable,
            run: () => {
              setReturning(true);
              return Promise.resolve(true);
            },
          },
          {
            label: "Anular venda",
            icon: Ban,
            show: canVoid,
            run: () => {
              setVoiding(true);
              return Promise.resolve(true);
            },
          },
        ]}
      />

      <SaleReturnDialog
        sale={returning ? ref : null}
        items={sale.items}
        onClose={() => setReturning(false)}
        onDone={() => router.invalidate()}
      />
      <SaleVoidDialog
        sale={voiding ? ref : null}
        onClose={() => setVoiding(false)}
        onDone={() => router.invalidate()}
      />
    </>
  );
}
