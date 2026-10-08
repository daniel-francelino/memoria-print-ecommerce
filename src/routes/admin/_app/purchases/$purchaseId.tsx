import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { IconButton } from "@/components/admin/icon-button";
import { PageHeader } from "@/components/admin/page-header";
import { RecordUnavailable } from "@/components/admin/record-unavailable";
import { PageSkeleton } from "@/components/admin/skeletons";
import { PurchaseActions } from "@/components/purchases/purchase-actions";
import { PurchaseForm } from "@/components/purchases/purchase-form";
import { PurchaseStatusBadge } from "@/components/purchases/purchase-status-badge";
import { ReasonDialog } from "@/components/purchases/reason-dialog";
import { Badge } from "@/components/ui/badge";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { useAuth } from "@/lib/auth/use-auth";
import { formatDate, formatMoney } from "@/lib/format";
import { getPurchase, reversePurchaseReceipt } from "@/lib/purchases/purchases.functions";
import { listSupplierOptions } from "@/lib/purchases/suppliers.functions";
import {
  placedViaLabels,
  type PurchaseDetail,
  type PurchaseReceipt,
  PurchaseState,
} from "@/lib/purchases/types";

export const Route = createFileRoute("/admin/_app/purchases/$purchaseId")({
  head: adminHead("Compra"),
  beforeLoad: ({ context }) => requireAction(context, "supply.view"),
  loader: async ({ params }) => ({
    result: await getPurchase({ data: { id: params.purchaseId } }),
    suppliers: await listSupplierOptions(),
  }),
  pendingComponent: () => <PageSkeleton />,
  component: PurchasePage,
});

const qty = (value: number) => String(value).replace(".", ",");

function PurchasePage() {
  const { result, suppliers } = Route.useLoaderData();

  if (!result.ok) {
    return (
      <RecordUnavailable
        title="Compra indisponível"
        message={result.message}
        backTo="/admin/purchases"
        backLabel="Voltar às compras"
      />
    );
  }

  const { purchase } = result;
  const draft = purchase.state === PurchaseState.Draft;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-8">
      <PageHeader
        title={purchase.number}
        description={purchase.supplierName}
        breadcrumbs={[
          { label: "Operação" },
          { label: "Compras", to: "/admin/purchases" },
          { label: purchase.number },
        ]}
        actions={
          <>
            <PurchaseStatusBadge state={purchase.state} overdue={purchase.overdue} />
            <PurchaseActions purchase={purchase} />
          </>
        }
      />

      {draft ? (
        <PurchaseForm
          key={`${purchase.id}-${purchase.version}`}
          purchase={purchase}
          suppliers={suppliers.ok ? suppliers.suppliers : []}
        />
      ) : (
        <>
          <Summary purchase={purchase} />
          <Lines purchase={purchase} />
        </>
      )}

      {draft ? null : <Receipts purchase={purchase} />}
      {draft ? null : <Invoices purchase={purchase} />}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-foreground">{value}</dd>
    </div>
  );
}

function Summary({ purchase }: { purchase: PurchaseDetail }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5 text-sm">
      <dl className="grid gap-3 sm:grid-cols-3">
        <Info label="Fornecedor" value={purchase.supplierName} />
        <Info label="Pedida em" value={purchase.orderedOn ? formatDate(purchase.orderedOn) : "—"} />
        <Info
          label="Chegada prevista"
          value={purchase.expectedOn ? formatDate(purchase.expectedOn) : "Data por confirmar"}
        />
        <Info
          label="Como se pediu"
          value={purchase.placedVia ? placedViaLabels[purchase.placedVia] : "—"}
        />
        <Info label="Referência" value={purchase.supplierRef ?? "—"} />
        <Info label="Portes" value={formatMoney(purchase.shippingCents)} />
        <Info label="Total previsto" value={formatMoney(purchase.totalCents)} />
      </dl>
      {purchase.cancelReason ? (
        <p className="text-foreground">Cancelada: {purchase.cancelReason}</p>
      ) : null}
      {purchase.notes ? (
        <p className="whitespace-pre-line text-muted-foreground">{purchase.notes}</p>
      ) : null}
    </section>
  );
}

function Lines({ purchase }: { purchase: PurchaseDetail }) {
  return (
    <section aria-labelledby="purchase-lines" className="space-y-3">
      <h2 id="purchase-lines" className="font-display text-xl text-foreground">
        Linhas
      </h2>
      <ul className="space-y-2">
        {purchase.lines.map((line) => {
          const open = Math.max(line.quantity - line.cancelled - line.received, 0);
          const over = line.received > line.quantity - line.cancelled;
          return (
            <li
              key={line.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm"
            >
              <div className="min-w-0">
                <p className="font-medium text-foreground">{line.description}</p>
                <p className="text-xs text-muted-foreground">
                  {line.stockItemId ? (
                    <>
                      <Link
                        to="/admin/stock/$stockItemId"
                        params={{ stockItemId: line.stockItemId }}
                        className="text-primary underline-offset-4 hover:underline"
                      >
                        {line.stockItemName ?? "Item de stock"}
                      </Link>
                      {line.tracked ? "" : " · sem contagem"}
                    </>
                  ) : (
                    "Linha livre"
                  )}
                  {line.unitPriceCents !== null
                    ? ` · ${formatMoney(line.unitPriceCents)} por ${line.unitLabel}`
                    : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-foreground">
                <span>
                  Chegaram {qty(line.received)} de {qty(line.quantity)} {line.unitLabel}
                </span>
                {open > 0 ? <Badge variant="outline">Faltam {qty(open)}</Badge> : null}
                {line.cancelled > 0 ? (
                  <Badge variant="outline">Cancelados {qty(line.cancelled)}</Badge>
                ) : null}
                {over ? <Badge variant="outline">Recebido a mais</Badge> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Receipts({ purchase }: { purchase: PurchaseDetail }) {
  const auth = useAuth();
  const router = useRouter();
  const [reversing, setReversing] = useState<PurchaseReceipt | null>(null);

  return (
    <section
      aria-labelledby="purchase-receipts"
      className="space-y-3 rounded-2xl border border-border bg-card p-5"
    >
      <h2 id="purchase-receipts" className="font-display text-xl text-foreground">
        Receções
      </h2>
      {purchase.receipts.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não chegou nada.</p>
      ) : (
        <ul className="space-y-3">
          {purchase.receipts.map((receipt) => (
            <li
              key={receipt.id}
              className="space-y-1 rounded-xl border border-border bg-background p-3 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-foreground">
                  {formatDate(receipt.receivedOn)}
                  {receipt.reversed ? (
                    <Badge variant="outline" className="ml-2">
                      Estornada
                    </Badge>
                  ) : null}
                </p>
                {can(auth, "supply.receive") && !receipt.reversed ? (
                  <IconButton
                    label="Estornar esta receção"
                    icon={Undo2}
                    destructive
                    onClick={() => setReversing(receipt)}
                  />
                ) : null}
              </div>
              <ul className="text-muted-foreground">
                {receipt.lines.map((line) => (
                  <li key={line.lineId}>
                    {qty(line.quantity)} × {line.description}
                    {line.unitPriceCents !== null ? ` · ${formatMoney(line.unitPriceCents)}` : ""}
                  </li>
                ))}
              </ul>
              {receipt.note ? <p className="text-muted-foreground">{receipt.note}</p> : null}
              {receipt.reverseReason ? (
                <p className="text-muted-foreground">Motivo do estorno: {receipt.reverseReason}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <ReasonDialog
        open={reversing !== null}
        onOpenChange={(open) => !open && setReversing(null)}
        title="Estornar receção?"
        description={
          <p>
            O material desta receção sai do stock outra vez. Só é possível se ainda houver
            quantidade disponível.
          </p>
        }
        confirmLabel="Estornar receção"
        onSubmit={async (reason) => {
          if (!reversing) return "Receção não encontrada.";
          const result = await reversePurchaseReceipt({
            data: { receiptId: reversing.id, reason },
          });
          if (!result.ok) return result.message;
          toast.success("Receção estornada.");
          setReversing(null);
          await router.invalidate();
          return null;
        }}
      />
    </section>
  );
}

function Invoices({ purchase }: { purchase: PurchaseDetail }) {
  if (purchase.invoices.length === 0) return null;
  const labels = { draft: "Rascunho", confirmed: "Confirmada", voided: "Anulada" } as const;
  return (
    <section
      aria-labelledby="purchase-invoices"
      className="space-y-3 rounded-2xl border border-border bg-card p-5"
    >
      <h2 id="purchase-invoices" className="font-display text-xl text-foreground">
        Faturas registadas
      </h2>
      <ul className="space-y-2">
        {purchase.invoices.map((invoice) => (
          <li key={invoice.id}>
            <Link
              to="/admin/expenses/$expenseId"
              params={{ expenseId: invoice.id }}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm transition-colors hover:bg-accent"
            >
              <span className="text-foreground">{invoice.description}</span>
              <span className="flex items-center gap-2">
                <span className="text-foreground">{formatMoney(invoice.amountCents)}</span>
                <Badge variant="outline">{labels[invoice.status]}</Badge>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
