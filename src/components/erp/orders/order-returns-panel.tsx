import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { SelectField } from "@/components/shared/admin/form-fields";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { OrderStatus, type OrderDetail } from "@/lib/erp/orders/types";
import {
  closeReturn,
  decideReturn,
  listOrderReturns,
  openReturn,
  receiveReturn,
  refundReturn,
} from "@/lib/erp/pod/returns/returns.functions";
import {
  ReturnBearer,
  ReturnState,
  returnBearerLabels,
  returnStateLabels,
  type ReturnRow,
} from "@/lib/erp/pod/returns/types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { Offer } from "@/lib/shared/enums";
import { formatDateTime, formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";

const DraftKind = {
  Open: "open",
  Approve: "approve",
  Reject: "reject",
  Close: "close",
} as const;
type DraftKind = (typeof DraftKind)[keyof typeof DraftKind];

const CLOSABLE: readonly ReturnState[] = [
  ReturnState.Approved,
  ReturnState.Rejected,
  ReturnState.Received,
];

type Draft = { kind: DraftKind; target: ReturnRow | null };

const bearerOptions = Object.values(ReturnBearer).map((value) => ({
  value,
  label: returnBearerLabels[value],
}));

const dialogs: Record<DraftKind, { title: string; description: string; confirm: string }> = {
  [DraftKind.Open]: {
    title: "Abrir devolução",
    description:
      "Escolha as quantidades e conte o motivo. O prazo vem da configuração do país; itens personalizados não entram.",
    confirm: "Abrir devolução",
  },
  [DraftKind.Approve]: {
    title: "Aprovar devolução",
    description:
      "Defina quem paga o envio da devolução. A observação é opcional (de 3 a 300 caracteres, se houver).",
    confirm: "Aprovar",
  },
  [DraftKind.Reject]: {
    title: "Recusar devolução",
    description: "Conte por que a devolução foi recusada. O texto fica no histórico.",
    confirm: "Recusar",
  },
  [DraftKind.Close]: {
    title: "Encerrar devolução",
    description: "Conte por que a devolução foi encerrada sem reembolso.",
    confirm: "Encerrar",
  },
};

export function OrderReturnsPanel({ order }: { order: OrderDetail }) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const canView = can(auth, Action.Returns.View);
  const canDecide = can(auth, Action.Returns.Decide);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [bearer, setBearer] = useState<string>(ReturnBearer.Brand);
  const [busy, setBusy] = useState(false);
  const list = useQuery({
    queryKey: [QueryKey.OrderReturns, order.id],
    queryFn: () => listOrderReturns({ data: { orderId: order.id } }),
    enabled: canView,
  });
  const returnable = order.lines.filter((line) => line.offer === Offer.Authorial);
  const opened = order.status !== OrderStatus.Draft && order.status !== OrderStatus.Cancelled;
  if (!canView || (!opened && !(list.data?.ok && list.data.rows.length > 0))) return null;

  const rows = list.data?.ok ? list.data.rows : [];

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: [QueryKey.OrderReturns, order.id] });
  }

  async function run(action: () => Promise<{ ok: boolean; message?: string }>, done: string) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.message ?? "Não foi possível salvar.");
        return;
      }
      toast.success(done);
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function refund(row: ReturnRow) {
    await run(async () => {
      const result = await refundReturn({ data: { returnId: row.id } });
      if (result.ok && result.capped)
        toast.info("O reembolso foi limitado ao valor ainda reembolsável.");
      return result;
    }, "Reembolso pedido. A devolução só conta como reembolsada quando o pagamento confirmar.");
  }

  async function submit(reason: string): Promise<string | null | false> {
    if (!draft) return false;
    const target = draft.target;
    const common = target ? { returnId: target.id, version: target.version } : null;
    let result: { ok: boolean; message?: string };
    if (draft.kind === DraftKind.Open) {
      const items = returnable
        .map((line) => ({ itemId: line.id, quantity: Number(quantities[line.id] ?? 0) }))
        .filter((item) => item.quantity > 0);
      result = await openReturn({ data: { orderId: order.id, reason, items } });
    } else if (common && draft.kind === DraftKind.Approve) {
      result = await decideReturn({
        data: {
          ...common,
          approve: true,
          bearer: bearer as ReturnBearer,
          refundCents: null,
          note: reason === "" ? null : reason,
        },
      });
    } else if (common && draft.kind === DraftKind.Reject) {
      result = await decideReturn({ data: { ...common, approve: false, note: reason } });
    } else if (common) {
      result = await closeReturn({ data: { ...common, note: reason } });
    } else {
      return false;
    }
    if (!result.ok) return result.message ?? "Não foi possível salvar.";
    await refresh();
    return null;
  }

  const dialog = draft ? dialogs[draft.kind] : dialogs[DraftKind.Open];

  return (
    <SectionCard className="space-y-3" aria-label="Devoluções">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <Undo2 className="size-5 text-muted-foreground" aria-hidden="true" />
          Devoluções
        </h2>
        {canDecide && returnable.length > 0 ? (
          <Button size="sm" onClick={() => setDraft({ kind: DraftKind.Open, target: null })}>
            Abrir devolução
          </Button>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma devolução neste pedido.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <li key={row.id} className="space-y-1 rounded-md border p-3 text-sm">
              <p className="font-medium">
                {returnStateLabels[row.state]} · {row.country} ·{" "}
                {formatMoney(row.refundCents ?? row.linesCents, row.currency)}
              </p>
              <p className="text-muted-foreground">
                {formatDateTime(row.requestedAt)} · {row.reason}
              </p>
              {row.shippingCostBearer ? (
                <p className="text-muted-foreground">
                  Envio pago por: {returnBearerLabels[row.shippingCostBearer]}
                </p>
              ) : null}
              {row.decisionNote ? (
                <p className="text-muted-foreground">{row.decisionNote}</p>
              ) : null}
              {canDecide ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {row.state === ReturnState.Requested ? (
                    <>
                      <Button
                        size="sm"
                        onClick={() => setDraft({ kind: DraftKind.Approve, target: row })}
                      >
                        Aprovar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDraft({ kind: DraftKind.Reject, target: row })}
                      >
                        Recusar
                      </Button>
                    </>
                  ) : null}
                  {row.state === ReturnState.Approved ? (
                    <Button
                      size="sm"
                      loading={busy}
                      onClick={() =>
                        void run(
                          () =>
                            receiveReturn({
                              data: { returnId: row.id, version: row.version, note: null },
                            }),
                          "Devolução recebida.",
                        )
                      }
                    >
                      Marcar como recebida
                    </Button>
                  ) : null}
                  {row.state === ReturnState.Received && can(auth, Action.Payments.Refund) ? (
                    <Button size="sm" loading={busy} onClick={() => void refund(row)}>
                      Pedir reembolso
                    </Button>
                  ) : null}
                  {CLOSABLE.includes(row.state) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDraft({ kind: DraftKind.Close, target: row })}
                    >
                      Encerrar
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <ReasonDialog
        key={`${draft?.kind ?? ""}-${draft?.target?.id ?? ""}`}
        open={draft !== null}
        onOpenChange={(next) => !next && setDraft(null)}
        title={dialog.title}
        description={dialog.description}
        confirmLabel={dialog.confirm}
        destructive={false}
        minLength={draft?.kind === DraftKind.Approve ? 0 : 3}
        onSubmit={submit}
      >
        {draft?.kind === DraftKind.Open
          ? returnable.map((line) => (
              <label key={line.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {line.productName} (até {line.quantity - line.cancelled})
                </span>
                <Input
                  type="number"
                  min={0}
                  max={line.quantity - line.cancelled}
                  className="w-20"
                  value={quantities[line.id] ?? ""}
                  onChange={(event) =>
                    setQuantities((current) => ({ ...current, [line.id]: event.target.value }))
                  }
                />
              </label>
            ))
          : null}
        {draft?.kind === DraftKind.Approve ? (
          <SelectField
            id="return-bearer"
            label="Quem paga o envio da devolução"
            value={bearer}
            onValueChange={setBearer}
            options={bearerOptions}
          />
        ) : null}
      </ReasonDialog>
    </SectionCard>
  );
}
