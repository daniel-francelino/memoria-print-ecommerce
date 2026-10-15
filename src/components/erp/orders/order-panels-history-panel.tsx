import { History } from "lucide-react";
import { formatDateTime } from "@/lib/shared/format";
import { orderStatusLabels, type OrderDetail, type OrderStatus } from "@/lib/erp/orders/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { PanelTitle } from "./order-panels-shared";

const logLabels: Record<string, string> = {
  created: "Rascunho criado",
  updated: "Encomenda atualizada",
  confirmed: "Encomenda confirmada",
  cancelled: "Encomenda cancelada",
  blocked: "Bloqueada",
  unblocked: "Desbloqueada",
  fulfilled: "Entrega registrada",
  reference_added: "Referência adicionada",
  reference_removed: "Referência removida",
  reference_link_added: "Link de referência adicionado",
  reference_link_removed: "Link de referência removido",
  received: "Recepção confirmada",
  completed: "Encomenda concluída",
  line_start_creation: "Criação iniciada",
  status_changed: "Status alterado",
};

function logActionLabel(entry: OrderDetail["log"][number]) {
  if (entry.action === "status_changed" && entry.fromStatus && entry.toStatus) {
    const from = orderStatusLabels[entry.fromStatus as OrderStatus] ?? entry.fromStatus;
    const to = orderStatusLabels[entry.toStatus as OrderStatus] ?? entry.toStatus;
    return `Status alterado: ${from} → ${to}`;
  }
  return logLabels[entry.action] ?? entry.action;
}

export function HistoryPanel({ order }: { order: OrderDetail }) {
  return (
    <SectionCard className="space-y-3">
      <PanelTitle icon={History}>Histórico</PanelTitle>
      <ul className="space-y-2 text-sm">
        {order.log.map((entry) => (
          <li key={entry.id} className="flex flex-wrap justify-between gap-2">
            <span className="text-foreground">
              {logActionLabel(entry)}
              {entry.reason ? (
                <span className="text-muted-foreground"> — {entry.reason}</span>
              ) : null}
            </span>
            <span className="text-xs text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
