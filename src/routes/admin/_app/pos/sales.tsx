import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { HandCoins, Receipt } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/admin/auth-shell";
import { PosHeader } from "@/components/pos/pos-header";
import { PosReceipt } from "@/components/pos/pos-receipt";
import { SaleStatusActions } from "@/components/sales/sale-status-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { centsToEurosInput, formatDateTime, formatMoney, parseEurosToCents } from "@/lib/format";
import { refundPayment } from "@/lib/payments/payments.functions";
import { paymentMethodLabels, type PaymentMethod } from "@/lib/payments/types";
import { listPosSessionSales, listPosSessions } from "@/lib/pos/pos.functions";
import { sessionCode, type PosSale } from "@/lib/pos/types";
import { getSale } from "@/lib/sales/sales.functions";
import { SaleStatus } from "@/lib/sales/types";

export const Route = createFileRoute("/admin/_app/pos/sales")({
  head: adminHead("Últimas vendas"),
  beforeLoad: ({ context }) => {
    requireAction(context, "pos.use");
    requireAction(context, "sales.view");
  },
  loader: async () => {
    const sessions = await listPosSessions();
    if (!sessions.ok || !sessions.mine) throw redirect({ to: "/admin/pos" });
    return {
      session: sessions.mine,
      sales: await listPosSessionSales({ data: { sessionId: sessions.mine.id } }),
    };
  },
  component: SalesPage,
});

function SalesPage() {
  const { session, sales } = Route.useLoaderData();
  const auth = useAuth();
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState(false);
  const [refunding, setRefunding] = useState(false);

  const rows = sales.ok ? sales.sales : [];
  const current = rows.find((row) => row.id === openId) ?? null;

  // The detail is fetched again whenever the figures of the row change (after a void, return or refund).
  const detail = useQuery({
    queryKey: ["pos-sale", openId, current?.status, current?.returnedCents, current?.receivedCents],
    queryFn: () => getSale({ data: { id: openId as string } }),
    enabled: openId !== null,
  });
  const sale = detail.data?.ok ? detail.data.sale : null;

  return (
    <div className="min-h-dvh">
      <PosHeader
        title="Últimas vendas"
        subtitle={sessionCode(session.number)}
        backTo="/admin/pos/sell"
        backLabel="Voltar à venda"
      />
      <main className="mx-auto max-w-2xl space-y-3 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {!sales.ok ? (
          <p role="alert" className="text-destructive">
            {sales.message}
          </p>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">Ainda não há vendas nesta caixa.</p>
        ) : (
          <ul className="space-y-2">
            {rows.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(row.id)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0">
                    <span className="block font-medium text-foreground">
                      {row.number}{" "}
                      {row.status === "voided" ? (
                        <Badge variant="destructive">Anulada</Badge>
                      ) : null}
                      {row.toRefundCents > 0 ? (
                        <Badge variant="outline">
                          Por devolver {formatMoney(row.toRefundCents)}
                        </Badge>
                      ) : null}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {formatDateTime(row.createdAt)}
                      {row.customerName ? ` · ${row.customerName}` : ""} ·{" "}
                      {Object.entries(row.payments)
                        .filter(([, cents]) => cents > 0)
                        .map(([method]) => paymentMethodLabels[method as PaymentMethod] ?? method)
                        .join(", ") || "Sem recebimento"}
                    </span>
                  </span>
                  <span className="shrink-0 text-lg font-semibold text-foreground">
                    {formatMoney(row.totalCents)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>

      <Dialog
        open={openId !== null && !receipt && !refunding}
        onOpenChange={(open) => !open && setOpenId(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">{current?.number ?? "Venda"}</DialogTitle>
            <DialogDescription>
              {current
                ? `${formatDateTime(current.createdAt)} · ${formatMoney(current.totalCents)}`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {detail.isLoading ? <p className="text-muted-foreground">A carregar…</p> : null}
          {detail.data && !detail.data.ok ? (
            <p role="alert" className="text-destructive">
              {detail.data.message}
            </p>
          ) : null}

          {sale && current ? (
            <div className="space-y-3 text-sm">
              <ul className="space-y-1">
                {sale.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3">
                    <span>
                      {item.quantity}× {item.description}
                      {item.returned > 0 ? ` (devolvidos ${item.returned})` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              {sale.voidReason ? (
                <p className="text-terracota">Anulada: {sale.voidReason}</p>
              ) : null}
              {current.toRefundCents > 0 ? (
                <p className="rounded-xl bg-areia-escura p-3">
                  Há <strong>{formatMoney(current.toRefundCents)}</strong> recebidos a devolver ao
                  cliente.
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" onClick={() => setReceipt(true)}>
                  <Receipt aria-hidden="true" />
                  Recibo
                </Button>
                {current.toRefundCents > 0 &&
                current.receivableId &&
                can(auth, "payments.refund") ? (
                  <Button type="button" variant="outline" onClick={() => setRefunding(true)}>
                    <HandCoins aria-hidden="true" />
                    Reembolsar
                  </Button>
                ) : null}
                <SaleStatusActions sale={sale} />
              </div>
              {sale.status === SaleStatus.Confirmed && !can(auth, "sales.void") ? (
                <p className="text-xs text-muted-foreground">
                  Anular e devolver exigem a permissão «Anular vendas».
                </p>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <PosReceipt
        sale={sale}
        pos={current}
        open={receipt}
        onOpenChange={(open) => setReceipt(open)}
      />

      <RefundDialog
        sale={current}
        open={refunding}
        onClose={() => setRefunding(false)}
        onDone={async () => {
          setRefunding(false);
          await router.invalidate();
        }}
      />
    </div>
  );
}

function RefundDialog({
  sale,
  open,
  onClose,
  onDone,
}: {
  sale: PosSale | null;
  open: boolean;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(() => crypto.randomUUID());

  // Suggest the whole amount to give back each time the dialog opens for a sale.
  const [seen, setSeen] = useState<string | null>(null);
  if (open && sale && seen !== sale.id) {
    setSeen(sale.id);
    setAmount(centsToEurosInput(sale.toRefundCents));
    setReason("");
    setError(null);
  }
  if (!open && seen !== null) setSeen(null);

  async function submit() {
    if (!sale?.receivableId || busy) return;
    setError(null);
    const cents = parseEurosToCents(amount);
    if (!cents) {
      setError("Indique um valor superior a zero, por exemplo 10,00.");
      return;
    }
    if (cents > sale.toRefundCents) {
      setError(`O máximo a devolver é ${formatMoney(sale.toRefundCents)}.`);
      return;
    }
    setBusy(true);
    const result = await refundPayment({
      data: {
        receivableId: sale.receivableId,
        amountCents: cents,
        method,
        reason,
        idempotencyKey: attempt,
      },
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Reembolso registado.");
    setAttempt(crypto.randomUUID());
    await onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">Reembolsar {sale?.number}</DialogTitle>
          <DialogDescription>
            Em numerário, o valor sai da caixa e reduz o numerário esperado no fecho.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="refund-amount">Valor (€)</Label>
            <Input
              id="refund-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="refund-method">Meio</Label>
            <Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}>
              <SelectTrigger id="refund-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(paymentMethodLabels) as PaymentMethod[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {paymentMethodLabels[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="refund-reason">Motivo</Label>
          <Textarea
            id="refund-reason"
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <FormError message={error} />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            {busy ? "A registar…" : "Reembolsar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
