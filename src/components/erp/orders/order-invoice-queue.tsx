import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, ReceiptText } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import {
  listOrdersWithoutInvoice,
  listRegisteredInvoices,
  voidInvoice,
} from "@/lib/erp/orders/invoices.functions";
import { voidInvoiceSchema } from "@/lib/erp/orders/invoices-schemas";
import {
  InvoiceKind,
  invoiceKindLabels,
  type PendingInvoiceOrder,
  type RegisteredInvoice,
} from "@/lib/erp/orders/invoices-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDate, formatDateTime, formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import { RegisterInvoiceDialog, type InvoiceTarget } from "./order-invoice-dialog";

const QUEUE_TITLE = "Faturas da loja";
const QUEUE_DESCRIPTION =
  "A fatura é emitida fora do ERP, no software certificado. Aqui você só registra o número e liga o PDF, que deve estar anexado ao pedido.";
const PENDING_TITLE = "Pedidos sem fatura";
const REGISTERED_TITLE = "Faturas registradas";
const LOADING = "Carregando…";
const LOAD_ERROR = "Não foi possível carregar as faturas da loja.";
const VOID_ERROR_FALLBACK = "Indique o motivo.";
const PENDING_KEY = "pending";
const REGISTERED_KEY = "registered";

type Draft = {
  target: InvoiceTarget;
  kind: InvoiceKind;
  creditsInvoiceId?: string;
};

type InvoiceRow = { key: string; label: string; detail: string; actions: ReactNode };

type ListQuery = {
  isError: boolean;
  data: { ok: boolean; message?: string } | undefined;
};

const failureOf = (query: ListQuery) => {
  if (query.isError) return LOAD_ERROR;
  if (query.data?.ok === false) return query.data.message ?? LOAD_ERROR;
  return null;
};

const pendingDetail = (row: PendingInvoiceOrder) =>
  [
    row.paidAt ? formatDateTime(row.paidAt) : null,
    row.totalCents !== null ? formatMoney(row.totalCents, row.currency ?? undefined) : null,
  ]
    .filter(Boolean)
    .join(" · ");

const registeredLabel = (row: RegisteredInvoice) =>
  [row.orderNumber, invoiceKindLabels[row.kind], row.series, row.number]
    .filter(Boolean)
    .join(" · ");

export function OrderInvoiceQueue() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const enabled = can(auth, Action.Shop.Invoice) && can(auth, Action.Orders.View);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [voiding, setVoiding] = useState<RegisteredInvoice | null>(null);
  const pending = useQuery({
    queryKey: [QueryKey.ShopInvoices, PENDING_KEY],
    queryFn: () => listOrdersWithoutInvoice(),
    enabled,
  });
  const registered = useQuery({
    queryKey: [QueryKey.ShopInvoices, REGISTERED_KEY],
    queryFn: () => listRegisteredInvoices(),
    enabled,
  });
  const pendingRows = pending.data?.ok ? pending.data.rows : [];
  const registeredRows = registered.data?.ok ? registered.data.rows : [];
  const failure = failureOf(pending) ?? failureOf(registered);
  const loading = pending.isPending || registered.isPending;
  const empty = pendingRows.length === 0 && registeredRows.length === 0;

  if (!enabled) return null;
  if (!failure && !loading && empty) return null;

  return (
    <SectionCard icon={ReceiptText} title={QUEUE_TITLE}>
      <p className="mb-3 text-sm text-muted-foreground">{QUEUE_DESCRIPTION}</p>
      {failure ? <p className="text-sm text-destructive">{failure}</p> : null}
      {loading ? <p className="text-sm text-muted-foreground">{LOADING}</p> : null}
      <InvoiceRows
        title={PENDING_TITLE}
        rows={pendingRows.map((row) => ({
          key: row.orderId,
          label: row.orderNumber,
          detail: pendingDetail(row),
          actions: (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDraft({ target: row, kind: InvoiceKind.Invoice })}
            >
              <ReceiptText aria-hidden="true" />
              Registrar fatura
            </Button>
          ),
        }))}
      />
      <InvoiceRows
        title={REGISTERED_TITLE}
        rows={registeredRows.map((row) => ({
          key: row.id,
          label: registeredLabel(row),
          detail: formatDate(row.issuedAt),
          actions: (
            <>
              {row.kind === InvoiceKind.Invoice ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setDraft({
                      target: {
                        orderId: row.orderId,
                        orderNumber: row.orderNumber,
                        orderVersion: row.orderVersion,
                      },
                      kind: InvoiceKind.CreditNote,
                      creditsInvoiceId: row.id,
                    })
                  }
                >
                  Nota de crédito
                </Button>
              ) : null}
              <Button type="button" size="sm" variant="outline" onClick={() => setVoiding(row)}>
                <Ban aria-hidden="true" />
                Anular
              </Button>
            </>
          ),
        }))}
      />
      {draft ? (
        <RegisterInvoiceDialog
          target={draft.target}
          kind={draft.kind}
          {...(draft.creditsInvoiceId ? { creditsInvoiceId: draft.creditsInvoiceId } : {})}
          onClose={() => setDraft(null)}
        />
      ) : null}
      <ReasonDialog
        open={voiding !== null}
        onOpenChange={(open) => !open && setVoiding(null)}
        icon={Ban}
        title="Anular documento"
        description="A anulação fica registrada com o motivo e o documento não pode ser reativado. Se a fatura for anulada, o pedido volta à fila."
        confirmLabel="Anular"
        onSubmit={async (reason) => {
          if (!voiding) return false;
          const parsed = voidInvoiceSchema.safeParse({ invoiceId: voiding.id, reason });
          if (!parsed.success) return parsed.error.issues[0]?.message ?? VOID_ERROR_FALLBACK;
          const result = await voidInvoice({ data: parsed.data });
          if (!result.ok) return result.message;
          toast.success("Documento anulado.");
          await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopInvoices] });
          return null;
        }}
      />
    </SectionCard>
  );
}

function InvoiceRows({ title, rows }: { title: string; rows: InvoiceRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="mt-3 space-y-2">
      <h3 className="text-sm font-medium text-foreground">{title}</h3>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm"
          >
            <span>
              {row.label}
              <span className="block text-xs text-muted-foreground">{row.detail}</span>
            </span>
            <span className="flex gap-2">{row.actions}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
