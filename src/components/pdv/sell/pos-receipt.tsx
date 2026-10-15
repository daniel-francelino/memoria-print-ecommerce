import { Printer, Receipt, Share2 } from "lucide-react";

import logoMemoria from "@/assets/shared/logo-memoria-transparent.png";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { formatDateTime, formatMoney } from "@/lib/shared/format";
import { paymentMethodLabels, type PaymentMethod } from "@/lib/erp/payments/types";
import type { PosSale } from "@/lib/pdv/sell/types";
import { lineNetCents, type SaleDetail, SaleStatus } from "@/lib/erp/sales/types";

export const RECEIPT_NOTICE = "Documento interno sem valor fiscal.";

/** The receipt as plain text, for the share sheet of the device (WhatsApp, email…). */
function receiptText(sale: SaleDetail, pos: PosSale) {
  const lines = sale.items.map(
    (item) => `${item.quantity}× ${item.description}: ${formatMoney(lineNetCents(item))}`,
  );
  const paid = Object.entries(pos.payments)
    .filter(([, cents]) => cents !== 0)
    .map(
      ([method, cents]) =>
        `${paymentMethodLabels[method as PaymentMethod] ?? method}: ${formatMoney(cents)}`,
    );
  return [
    `Memoria Print · ${sale.number}`,
    formatDateTime(sale.createdAt),
    "",
    ...lines,
    "",
    `Total: ${formatMoney(sale.totalCents)}`,
    ...paid,
    ...(pos.toCollectCents > 0 ? [`Por receber: ${formatMoney(pos.toCollectCents)}`] : []),
    "",
    RECEIPT_NOTICE,
  ].join("\n");
}

/**
 * Management receipt of a sale: shown on screen, shared as text or printed by the browser. It has no fiscal
 * value and carries no personal data of the customer.
 */
export function PosReceipt({
  sale,
  pos,
  open,
  onOpenChange,
}: {
  sale: SaleDetail | null;
  pos: PosSale | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function share() {
    if (!sale || !pos) return;
    try {
      await navigator.share({ title: `Recibo ${sale.number}`, text: receiptText(sale, pos) });
    } catch {
      /* the person closed the share sheet */
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex items-center gap-2 font-display text-xl">
            <Receipt className="size-5 text-muted-foreground" aria-hidden="true" />
            Recibo de gestão
          </DialogTitle>
          <DialogDescription>Resumo interno da venda, sem valor fiscal.</DialogDescription>
        </DialogHeader>

        {sale && pos ? (
          <div id="pos-receipt" className="space-y-3 text-sm text-foreground">
            <div className="text-center">
              <img src={logoMemoria} alt="Memoria Print" className="mx-auto h-16 w-auto" />
              <p className="mt-1 font-medium">{sale.number}</p>
              <p className="text-muted-foreground">{formatDateTime(sale.createdAt)}</p>
            </div>

            <ul className="space-y-1 border-y border-dashed border-border py-3">
              {sale.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-3">
                  <span>
                    {item.quantity}× {item.description}
                  </span>
                  <span className="shrink-0">{formatMoney(lineNetCents(item))}</span>
                </li>
              ))}
            </ul>

            <dl className="space-y-1">
              {sale.discountCents > 0 ? (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Desconto</dt>
                  <dd>−{formatMoney(sale.discountCents)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between text-base font-semibold">
                <dt>Total</dt>
                <dd>{formatMoney(sale.totalCents)}</dd>
              </div>
              {sale.returnedCents > 0 ? (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Devolvido</dt>
                  <dd>−{formatMoney(sale.returnedCents)}</dd>
                </div>
              ) : null}
              {Object.entries(pos.payments)
                .filter(([, cents]) => cents !== 0)
                .map(([method, cents]) => (
                  <div key={method} className="flex justify-between">
                    <dt className="text-muted-foreground">
                      {paymentMethodLabels[method as PaymentMethod] ?? method}
                    </dt>
                    <dd>{formatMoney(cents)}</dd>
                  </div>
                ))}
              {pos.toCollectCents > 0 ? (
                <div className="flex justify-between font-medium">
                  <dt>Por receber</dt>
                  <dd>{formatMoney(pos.toCollectCents)}</dd>
                </div>
              ) : null}
            </dl>

            {sale.status === SaleStatus.Voided ? (
              <p className="text-center font-medium text-terracota">Venda anulada</p>
            ) : null}
            <p className="text-center text-xs text-muted-foreground">{RECEIPT_NOTICE}</p>
          </div>
        ) : null}

        <DialogFooter className="print:hidden">
          {canShare ? (
            <Button type="button" variant="outline" onClick={() => void share()}>
              <Share2 aria-hidden="true" />
              Compartilhar
            </Button>
          ) : null}
          <Button type="button" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Imprimir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
