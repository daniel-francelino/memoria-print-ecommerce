import { ArrowLeft, FileDown } from "lucide-react";
import { useState } from "react";

import logoMemoria from "@/assets/logo-memoria-transparent.png";
import { TextAreaField } from "@/components/admin/form-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDate, formatMoney } from "@/lib/format";
import {
  deliveryMethodLabels,
  lineTotalCents,
  OrderStatus,
  paymentTermsLabels,
  type OrderDetail,
} from "@/lib/orders/types";

type Kind = "quote" | "order";

const kindLabels: Record<Kind, string> = { quote: "Orçamento", order: "Pedido" };

/**
 * The order as a document to send: a quote or the order itself, with the lines and the values. It
 * shows on screen as it will print, and "Exportar PDF" opens the browser's print window, where
 * "Salvar como PDF" gives the file. Costs and internal notes are never part of it.
 */
export function OrderDocumentDialog({
  order,
  open,
  onOpenChange,
}: {
  order: OrderDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [kind, setKind] = useState<Kind>(order.status === OrderStatus.Draft ? "quote" : "order");
  const [notes, setNotes] = useState("");

  const lines = order.lines.filter((line) => line.quantity > line.cancelled);
  const total = order.status === OrderStatus.Draft ? order.agreedCents : order.currentCents;
  const title = `${kindLabels[kind]} ${order.number}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader className="print:hidden">
          <DialogTitle className="flex items-center gap-2">
            <FileDown className="size-5 text-muted-foreground" aria-hidden="true" />
            Exportar em PDF
          </DialogTitle>
          <DialogDescription>
            Confira o documento. Ao exportar, o navegador abre a janela de impressão: escolha
            «Salvar como PDF» como destino.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 print:hidden">
          <div role="group" aria-label="Tipo de documento" className="flex gap-1">
            {(Object.keys(kindLabels) as Kind[]).map((key) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={kind === key ? "default" : "outline"}
                aria-pressed={kind === key}
                onClick={() => setKind(key)}
              >
                {kindLabels[key]}
              </Button>
            ))}
          </div>
          <TextAreaField
            id="document-notes"
            label="Observações"
            tip={{
              label: "Sobre as observações",
              content:
                "Opcional. Aparece no fim do documento, por exemplo a chave Pix ou as condições do pedido.",
            }}
            value={notes}
            maxLength={500}
            rows={2}
            onValueChange={setNotes}
          />
        </div>

        <article
          id="order-document"
          aria-label={title}
          className="space-y-5 rounded-xl border border-border bg-white p-6 text-sm text-foreground print:border-0 print:p-0"
        >
          <header className="flex items-start justify-between gap-4">
            <img src={logoMemoria} alt="Memoria Print" className="h-12 w-auto" />
            <div className="text-right">
              <h2 className="font-display text-2xl">{title}</h2>
              <p className="text-xs text-muted-foreground">Emitido em {formatDate(new Date())}</p>
            </div>
          </header>

          <section className="grid gap-1 sm:grid-cols-2">
            <p>
              <span className="text-muted-foreground">Cliente: </span>
              {order.customer?.name ?? "—"}
            </p>
            <p>
              <span className="text-muted-foreground">Prazo: </span>
              {order.dueDate ? formatDate(order.dueDate) : "a combinar"}
            </p>
            <p>
              <span className="text-muted-foreground">Entrega: </span>
              {deliveryMethodLabels[order.deliveryMethod]}
            </p>
            <p>
              <span className="text-muted-foreground">Pagamento: </span>
              {order.paymentTerms ? paymentTermsLabels[order.paymentTerms] : "a combinar"}
            </p>
          </section>

          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-2 font-medium">Item</th>
                <th className="px-2 py-2 text-right font-medium">Qtd.</th>
                <th className="px-2 py-2 text-right font-medium">Unitário</th>
                <th className="px-2 py-2 text-right font-medium">Desconto</th>
                <th className="py-2 pl-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.id} className="border-b border-border align-top">
                  <td className="py-2 pr-2">
                    {line.productName}
                    <span className="block text-xs text-muted-foreground">{line.description}</span>
                  </td>
                  <td className="px-2 py-2 text-right">{line.quantity - line.cancelled}</td>
                  <td className="px-2 py-2 text-right">{formatMoney(line.unitPriceCents)}</td>
                  <td className="px-2 py-2 text-right">
                    {line.discountCents > 0 ? formatMoney(line.discountCents) : "—"}
                  </td>
                  <td className="py-2 pl-2 text-right">{formatMoney(lineTotalCents(line))}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="ml-auto w-full max-w-xs space-y-1">
            <div className="flex justify-between gap-3 text-base font-medium">
              <dt>Total</dt>
              <dd>{formatMoney(total)}</dd>
            </div>
            {order.depositCents > 0 ? (
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Sinal combinado</dt>
                <dd>{formatMoney(order.depositCents)}</dd>
              </div>
            ) : null}
          </dl>

          {notes.trim() ? (
            <p className="whitespace-pre-wrap break-words rounded-lg bg-muted p-3 print:bg-transparent print:p-0">
              {notes.trim()}
            </p>
          ) : null}

          <footer className="border-t border-border pt-3 text-xs text-muted-foreground">
            Memoria Print · memoriaprint.pt
          </footer>
        </article>

        <DialogFooter className="print:hidden sm:justify-between">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          <Button type="button" onClick={() => window.print()}>
            <FileDown aria-hidden="true" />
            Exportar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
