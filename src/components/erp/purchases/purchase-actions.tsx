import { useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  Ban,
  CalendarClock,
  PackageCheck,
  Receipt,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { RecordActions } from "@/components/shared/admin/record-actions";
import { ReasonDialog } from "@/components/erp/purchases/reason-dialog";
import { ReceiveDialog } from "@/components/erp/purchases/receive-dialog";
import { Button } from "@/components/shared/ui/button";
import { DatePickerField } from "@/components/shared/ui/date-picker-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import {
  cancelPurchase,
  deletePurchaseDraft,
  orderPurchase,
  purchaseToExpense,
  setPurchaseExpected,
} from "@/lib/erp/purchases/purchases.functions";
import type { PurchaseDetail } from "@/lib/erp/purchases/types";
import { PurchaseState } from "@/lib/erp/purchases/types";

/**
 * Header buttons of a purchase: order a draft, record what arrived, change the expected date,
 * start the invoice as an expense, and cancel or delete.
 */
export function PurchaseActions({ purchase }: { purchase: PurchaseDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const action = useServerAction();
  const [receiving, setReceiving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [moving, setMoving] = useState(false);

  const manage = can(auth, "supply.manage");
  const draft = purchase.state === PurchaseState.Draft;
  const waiting =
    purchase.state === PurchaseState.Ordered || purchase.state === PurchaseState.Partial;
  const hasReceipts = purchase.receipts.some((receipt) => !receipt.reversed);

  return (
    <>
      <RecordActions
        busy={action.busy}
        actions={[
          {
            label: "Pedir ao fornecedor",
            icon: Send,
            show: draft && manage,
            confirm: {
              title: "Marcar como pedida?",
              description: (
                <p>
                  Fica registrado que {purchase.number} foi pedida a {purchase.supplierName}. Não se
                  edita mais; depois só se registra o que chega.
                </p>
              ),
              confirmLabel: "Marcar como pedida",
            },
            run: () =>
              action.run(
                () => orderPurchase({ data: { id: purchase.id, expectedOn: purchase.expectedOn } }),
                { success: "Compra pedida.", after: () => router.invalidate() },
              ),
          },
          {
            label: "Registrar o que chegou",
            icon: PackageCheck,
            show: waiting && can(auth, "supply.receive"),
            run: () => {
              setReceiving(true);
              return Promise.resolve(true);
            },
          },
          {
            label: "Mudar a data prevista",
            icon: CalendarClock,
            show: waiting && manage,
            run: () => {
              setMoving(true);
              return Promise.resolve(true);
            },
          },
          {
            label: "Registrar a fatura como despesa",
            icon: Receipt,
            show: waiting && can(auth, "expenses.create"),
            confirm: {
              title: "Registrar a fatura?",
              description: (
                <p>
                  Cria uma despesa em rascunho com o valor{" "}
                  {hasReceipts ? "do que já chegou" : "pedido"}, ligada a esta compra. Poderá
                  corrigi-la antes de a confirmar.
                </p>
              ),
              confirmLabel: "Criar despesa",
            },
            run: async () => {
              const result = await purchaseToExpense({ data: { id: purchase.id } });
              if (!result.ok) {
                toast.error(result.message);
                return false;
              }
              toast.success("Despesa criada em rascunho.");
              await router.navigate({
                to: "/admin/expenses/$expenseId",
                params: { expenseId: result.expenseId },
              });
              return true;
            },
          },
          {
            label: "Excluir rascunho",
            icon: Trash2,
            show: draft && manage,
            confirm: {
              title: "Excluir rascunho?",
              description: <p>O rascunho {purchase.number} é excluído definitivamente.</p>,
              confirmLabel: "Excluir",
              destructive: true,
            },
            run: () =>
              action.run(() => deletePurchaseDraft({ data: { id: purchase.id } }), {
                success: "Rascunho excluído.",
                after: () => router.navigate({ to: "/admin/purchases" }),
              }),
          },
          {
            label: hasReceipts ? "Cancelar o que falta chegar" : "Cancelar compra",
            icon: Ban,
            show: waiting && manage,
            run: () => {
              setCancelling(true);
              return Promise.resolve(true);
            },
          },
        ]}
      />

      {receiving ? <ReceiveDialog purchase={purchase} open onOpenChange={setReceiving} /> : null}

      <ReasonDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={hasReceipts ? "Cancelar o que falta chegar?" : "Cancelar compra?"}
        description={
          <p>
            {hasReceipts
              ? "O que já chegou mantém-se no estoque; só o restante deixa de ser esperado."
              : `A compra ${purchase.number} fica cancelada e deixa de contar como material a chegar.`}
          </p>
        }
        confirmLabel={hasReceipts ? "Cancelar o restante" : "Cancelar compra"}
        onSubmit={async (reason) => {
          const result = await cancelPurchase({ data: { id: purchase.id, reason } });
          if (!result.ok) return result.message;
          toast.success(hasReceipts ? "Restante cancelado." : "Compra cancelada.");
          await router.invalidate();
          return null;
        }}
      />

      {moving ? <ExpectedDialog purchase={purchase} onClose={() => setMoving(false)} /> : null}
    </>
  );
}

function ExpectedDialog({ purchase, onClose }: { purchase: PurchaseDetail; onClose: () => void }) {
  const router = useRouter();
  const [date, setDate] = useState(purchase.expectedOn ?? "");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    setBusy(true);
    const result = await setPurchaseExpected({
      data: { id: purchase.id, expectedOn: date || null },
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success("Data prevista atualizada.");
    onClose();
    await router.invalidate();
  }

  return (
    <Dialog open onOpenChange={(open) => !busy && !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="size-5 text-muted-foreground" aria-hidden="true" />
            Nova data prevista
          </DialogTitle>
          <DialogDescription>
            A alteração fica registrada nas notas da compra e recomeça os avisos de chegada.
          </DialogDescription>
        </DialogHeader>
        <DatePickerField
          id="expected-date"
          label="Chegada prevista"
          clearable
          value={date}
          onChange={setDate}
          tip={{
            label: "Sobre a data prevista",
            content: "Deixe vazio para «Data por confirmar».",
          }}
        />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            <ArrowLeft aria-hidden="true" />
            Voltar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void save()}>
            <Save aria-hidden="true" />
            {busy ? "Salvando…" : "Salvar data"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
