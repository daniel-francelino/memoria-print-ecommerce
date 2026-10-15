import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";

import { Button } from "@/components/shared/ui/button";
import { formatMoney } from "@/lib/shared/format";

import type { SaleDone } from "./pos-sell-draft";

/** The sale that just went through: total, change to give, receipt and «new sale». */
export function PosSaleDone({ done, onNewSale }: { done: SaleDone; onNewSale: () => void }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-cacto bg-card p-4"
    >
      <Check className="size-6 text-cacto" aria-hidden="true" />
      {/* Wide enough to keep the text on one line; the buttons go below on a phone. */}
      <div className="min-w-[12rem] flex-1">
        <p className="font-medium text-foreground">Venda concluída · {formatMoney(done.total)}</p>
        {done.change > 0 ? (
          <p className="text-sm text-muted-foreground">
            Troco a dar: <strong>{formatMoney(done.change)}</strong>
          </p>
        ) : null}
        <p className="font-hand text-xl text-argila">Obrigada!</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm" className="min-h-11">
          <Link to="/admin/pos/sales" search={{ sale: done.id, receipt: true }}>
            Recibo
          </Link>
        </Button>
        <Button type="button" size="sm" className="min-h-11" onClick={onNewSale}>
          Nova venda
        </Button>
      </div>
    </div>
  );
}

/** The order created from the cart. */
export function PosOrderDone({ orderId }: { orderId: string }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-cacto bg-card p-4"
    >
      <Check className="size-6 text-cacto" aria-hidden="true" />
      <p className="min-w-0 flex-1 font-medium text-foreground">Encomenda criada.</p>
      <Button asChild variant="outline" size="sm">
        <Link to="/admin/orders/$orderId" params={{ orderId }} target="_blank">
          Ver encomenda
        </Link>
      </Button>
    </div>
  );
}
