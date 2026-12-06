import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { ReceivableStatusBadge } from "@/components/erp/payments/receivable-status-badge";
import { Badge } from "@/components/shared/ui/badge";
import { formatDate, formatMoney } from "@/lib/shared/format";
import type { PaymentRow } from "@/lib/erp/payments/payments.functions";
import { paymentKindLabels, paymentMethodLabels, type Receivable } from "@/lib/erp/payments/types";

export const PAYMENT_PAGE_SIZE = 10;

export type PaymentTab = "to_collect" | "to_refund" | "movements" | "exceptions" | "events";

export const paymentTabs: { value: PaymentTab; label: string }[] = [
  { value: "to_collect", label: "A receber" },
  { value: "to_refund", label: "Devolvendo" },
  { value: "movements", label: "Recebimentos" },
  { value: "exceptions", label: "Exceções" },
  { value: "events", label: "Eventos" },
];

export const receivableColumns = (
  view: "to_collect" | "to_refund",
): DataTableColumn<Receivable>[] => [
  {
    id: "account",
    label: "Conta",
    cell: (item) => (
      <RecordCell
        subtitle={`Devido ${formatMoney(item.dueCents, item.currency)} · recebido ${formatMoney(item.receivedCents, item.currency)}`}
        truncateSubtitle
      >
        <span>
          {item.customerName ?? "Sem cliente"} · {item.orderNumber ?? item.saleNumber}
        </span>
      </RecordCell>
    ),
  },
  {
    id: "due",
    label: "Vencimento",
    cell: (item) => (item.nextDueDate ? formatDate(item.nextDueDate) : "—"),
  },
  {
    id: "status",
    label: "Estado",
    cell: (item) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <ReceivableStatusBadge status={item.status} />
        {item.overdue ? <Badge variant="destructive">Em atraso</Badge> : null}
      </div>
    ),
  },
  {
    id: "amount",
    label: view === "to_collect" ? "Por receber" : "Por devolver",
    cell: (item) =>
      formatMoney(view === "to_collect" ? item.toCollectCents : item.toRefundCents, item.currency),
  },
];

export const movementColumns: DataTableColumn<PaymentRow>[] = [
  {
    id: "movement",
    label: "Movimento",
    cell: (item) => (
      <RecordCell subtitle={`${item.who} · ${item.origin}`} truncateSubtitle>
        <span className={item.reversed ? "text-muted-foreground line-through" : undefined}>
          {paymentKindLabels[item.kind]} · {paymentMethodLabels[item.method]}
        </span>
      </RecordCell>
    ),
  },
  { id: "date", label: "Data", cell: (item) => formatDate(item.effectiveDate) },
  { id: "reference", label: "Referência", cell: (item) => item.reference ?? "—" },
  {
    id: "status",
    label: "Estado",
    cell: (item) => (item.reversed ? <Badge variant="outline">Estornado</Badge> : null),
  },
  {
    id: "amount",
    label: "Valor",
    cell: (item) =>
      `${item.effectCents < 0 ? "−" : ""}${formatMoney(item.amountCents, item.currency)}`,
  },
];
