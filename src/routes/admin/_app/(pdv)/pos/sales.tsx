import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { ArrowLeft, HandCoins, Receipt, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { MoneyField } from "@/components/shared/admin/form-fields";
import { PosHeader } from "@/components/pdv/sell/pos-header";
import { PosReceipt } from "@/components/pdv/sell/pos-receipt";
import { SaleStatusActions } from "@/components/erp/sales/sale-status-actions";
import { badgeVariants } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Textarea } from "@/components/shared/ui/textarea";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { PosPageSkeleton } from "@/components/pdv/sell/pos-skeleton";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { centsToEurosInput, formatDateTime, formatMoney, parseEurosToCents } from "@/lib/shared/format";
import { refundPayment } from "@/lib/erp/payments/payments.functions";
import { paymentMethodLabels, type PaymentMethod } from "@/lib/erp/payments/types";
import { listPosSessionSales, listPosSessions } from "@/lib/pdv/sell/pos.functions";
import { sessionCode, type PosSale } from "@/lib/pdv/sell/types";
import { getSale } from "@/lib/erp/sales/sales.functions";
import { SaleStatus } from "@/lib/erp/sales/types";

export const Route = createFileRoute("/admin/_app/(pdv)/pos/sales")({
  head: adminHead("Últimas vendas"),
  // `sale` opens a sale (and `receipt` its receipt) straight away, e.g. right after selling it.
  validateSearch: (search: Record<string, unknown>): { sale?: string; receipt?: boolean } => ({
    ...(typeof search["sale"] === "string" && /^[0-9a-f-]{36}$/.test(search["sale"])
      ? { sale: search["sale"] }
      : {}),
    ...(search["receipt"] === true || search["receipt"] === "true" ? { receipt: true } : {}),
  }),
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
  pendingMs: 150,
  pendingComponent: PosPageSkeleton,
  component: SalesPage,
});

function SalesPage() {
  const { session, sales } = Route.useLoaderData();
  const search = Route.useSearch();
  const auth = useAuth();
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(search.sale ?? null);
  const [receipt, setReceipt] = useState(Boolean(search.sale && search.receipt));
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
      <div className="mx-auto max-w-2xl space-y-3 p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {!sales.ok ? (
          <p role="alert" className="text-destructive">
            {sales.message}
          </p>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-muted-foreground">Ainda não há vendas nesta caixa.</p>
        ) : (
          <ul className="space-y-2">
            {rows.length >= 100 ? (
              <li className="text-sm text-muted-foreground">
                Mostrando as 100 vendas mais recentes desta caixa. As outras estão em Vendas, no
                ERP.
              </li>
            ) : null}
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
                        // Spans: the badge component is a div, which cannot sit inside a button.
                        <span className={badgeVariants({ variant: "destructive" })}>Anulada</span>
                      ) : null}
                      {row.toRefundCents > 0 ? (
                        <span className={badgeVariants({ variant: "outline" })}>
                          Por devolver {formatMoney(row.toRefundCents)}
                        </span>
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
      </div>

      <Dialog
        open={openId !== null && !receipt && !refunding}
        onOpenChange={(open) => !open && setOpenId(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-xl">
              <Receipt className="size-5 text-muted-foreground" aria-hidden="true" />
              {current?.number ?? "Venda"}
            </DialogTitle>
            <DialogDescription>
              {current
                ? `${formatDateTime(current.createdAt)} · ${formatMoney(current.totalCents)}`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {detail.isLoading ? <p className="text-muted-foreground">Carregando…</p> : null}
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
    let result: Awaited<ReturnType<typeof refundPayment>>;
    try {
      result = await refundPayment({
        data: {
          receivableId: sale.receivableId,
          amountCents: cents,
          method,
          reason,
          idempotencyKey: attempt,
        },
      });
    } catch {
      // The same key is kept: trying again never refunds twice.
      setError("Não foi possível falar com o servidor. Tente de novo.");
      return;
    } finally {
      setBusy(false);
    }
    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success("Reembolso registrado.");
    setAttempt(crypto.randomUUID());
    await onDone();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && !next && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-xl">
            <Undo2 className="size-5 text-muted-foreground" aria-hidden="true" />
            Reembolsar {sale?.number}
          </DialogTitle>
          <DialogDescription>
            Em dinheiro, o valor sai da caixa e reduz o dinheiro esperado no fecho.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <MoneyField
            id="refund-amount"
            label="Valor "
            required
            value={amount}
            onValueChange={setAmount}
            disabled={busy}
          />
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
            <ArrowLeft aria-hidden="true" /> Voltar{" "}
          </Button>
          <Button type="button" disabled={busy} onClick={() => void submit()}>
            <Undo2 aria-hidden="true" />
            {busy ? "Registrando…" : "Reembolsar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
