import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { cancelOrder } from "@/lib/erp/orders/orders.functions";
import { OrderStatus } from "@/lib/erp/orders/types";
import {
  cancelPodOrder,
  listPodCancelRows,
  refundPodCancel,
  resetPodCancel,
} from "@/lib/erp/pod/cancel.functions";
import {
  POD_CANCEL_REASON_MAX,
  POD_CANCEL_REASON_MIN,
  PodCancelNotice,
  PodCancelState,
  podCancelNotices,
  podCancelStateLabelOf,
  type PodCancelRow,
} from "@/lib/erp/pod/cancel-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";

const TITLE = "Cancelar na Gelato";
const DESCRIPTION =
  "Pedidos enviados à Gelato que ainda podem ser cancelados. O cancelamento e o reembolso são dois passos separados, cada um com confirmação.";
const LOADING = "Carregando…";
const LOAD_ERROR = "Não foi possível carregar os pedidos da Gelato.";
const CANCEL_LABEL = "Cancelar na Gelato";
const CHECK_LABEL = "Conferir cancelamento";
const REFUND_LABEL = "Reembolsar";
const OVERRIDE_LABEL = "Reembolsar sem confirmação";
const ORDER_LABEL = "Cancelar pedido no ERP";
const RESET_LABEL = "Marcar como não cancelado";
const ORDER_DESCRIPTION =
  "A Gelato confirmou o cancelamento. Agora cancele o pedido no ERP: é isso que reduz o valor devido e libera o reembolso (próximo passo). Se houver envios em trânsito, o ERP não deixa cancelar até a entrega ser conferida.";
const RESET_DESCRIPTION =
  "Use só depois de conferir na Gelato que o pedido NÃO foi cancelado (por exemplo, o pedido de cancelamento nunca chegou). O pedido volta ao estado anterior e poderá ser cancelado de novo. Não dá se já houver reembolso.";
const OVERRIDE_NEEDS_ORDER = "Para reembolsar sem confirmação, cancele antes o pedido no ERP.";
const NEXT_ORDER = "Próximo passo: cancelar o pedido no ERP.";
const OTHER_RECEIPTS =
  "Há outros recebimentos neste pedido: só o primeiro foi reembolsado. Confira o pedido.";
const CANCEL_DESCRIPTION =
  "A Gelato será avisada para não produzir este pedido. Se ele já estiver em produção, o cancelamento é recusado e uma ocorrência é aberta. O reembolso do cliente é um passo à parte, só depois da confirmação da Gelato. O motivo fica registrado com o seu nome.";
const CHECK_DESCRIPTION =
  "O cancelamento já foi pedido e a Gelato não respondeu. Vamos apenas consultar o estado, sem pedir de novo. O motivo fica registrado.";
const REFUND_DESCRIPTION =
  "A Gelato confirmou o cancelamento. O valor pago será devolvido ao cliente pelo meio de pagamento original, uma única vez para este pedido.";
const OVERRIDE_DESCRIPTION =
  "A Gelato ainda não confirmou o cancelamento. Reembolsar agora é decisão da equipe e fica registrada com o motivo. Se a Gelato produzir e enviar o pedido, o custo não volta e uma ocorrência é aberta.";
const FAILED = "Não foi possível concluir. Tente de novo.";
const REFUND_STARTED = "Reembolso pedido. Acompanhe o estado no pedido.";
const REFUND_VERIFYING = "O reembolso está em verificação. Não repita.";
const DETAIL_SEPARATOR = " · ";

const CancelMode = {
  Cancel: "cancel",
  Refund: "refund",
  Override: "override",
  Order: "order",
  Reset: "reset",
} as const;
type CancelMode = (typeof CancelMode)[keyof typeof CancelMode];

type Draft = { row: PodCancelRow; mode: CancelMode };

const toasters = {
  [PodCancelNotice.Success]: toast.success,
  [PodCancelNotice.Warning]: toast.warning,
};

const failureOf = (query: {
  isError: boolean;
  data: { ok: boolean; message?: string } | undefined;
}) => {
  if (query.isError) return LOAD_ERROR;
  if (query.data?.ok === false) return query.data.message ?? LOAD_ERROR;
  return null;
};

async function cancelInErp(target: Draft, reason: string | null): Promise<string | null> {
  const result = await cancelOrder({
    data: { id: target.row.orderId, reason: reason ?? "" },
  }).catch(() => ({ ok: false as const, message: FAILED }));
  return result.ok ? null : result.message;
}

async function reset(target: Draft, reason: string | null): Promise<string | null> {
  const result = await resetPodCancel({
    data: { podOrderId: target.row.id, version: target.row.version, reason: reason ?? "" },
  }).catch(() => ({ ok: false as const, message: FAILED }));
  return result.ok ? null : result.message;
}

async function cancel(target: Draft, reason: string | null): Promise<string | null> {
  const result = await cancelPodOrder({
    data: {
      podOrderId: target.row.id,
      version: target.row.version,
      reason: reason ?? "",
      confirmed: true,
    },
  }).catch(() => ({ ok: false as const, message: FAILED }));
  if (!result.ok) return result.message;
  const notice = podCancelNotices[result.view.kind];
  toasters[notice.tone](notice.message);
  return null;
}

const dialogOf = (draft: Draft | null) => {
  if (draft?.mode === CancelMode.Order) {
    return { label: ORDER_LABEL, description: ORDER_DESCRIPTION, icon: Ban };
  }
  if (draft?.mode === CancelMode.Reset) {
    return { label: RESET_LABEL, description: RESET_DESCRIPTION, icon: Undo2 };
  }
  if (draft?.mode === CancelMode.Refund) {
    return { label: REFUND_LABEL, description: REFUND_DESCRIPTION, icon: Undo2 };
  }
  if (draft?.mode === CancelMode.Override) {
    return { label: OVERRIDE_LABEL, description: OVERRIDE_DESCRIPTION, icon: Undo2 };
  }
  if (draft?.row.state === PodCancelState.CancelRequested) {
    return { label: CHECK_LABEL, description: CHECK_DESCRIPTION, icon: Ban };
  }
  return { label: CANCEL_LABEL, description: CANCEL_DESCRIPTION, icon: Ban };
};

export function OrderPodCancel() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const enabled = can(auth, Action.Shop.View) && can(auth, Action.Pod.View);
  const canCancel = can(auth, Action.Pod.Cancel);
  const canRefund = canCancel && can(auth, Action.Payments.Refund);
  const canOrderCancel = can(auth, Action.Orders.Cancel);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const list = useQuery({
    queryKey: [QueryKey.PodCancel],
    queryFn: () => listPodCancelRows(),
    enabled,
  });
  const rows = list.data?.ok ? list.data.rows : [];
  const failure = failureOf(list);

  async function run(target: Draft, reason: string | null) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    try {
      const failed = await perform(target, reason);
      await queryClient.invalidateQueries({ queryKey: [QueryKey.PodCancel] });
      return failed;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function perform(target: Draft, reason: string | null): Promise<string | null> {
    if (target.mode === CancelMode.Cancel) return cancel(target, reason);
    if (target.mode === CancelMode.Order) return cancelInErp(target, reason);
    if (target.mode === CancelMode.Reset) return reset(target, reason);
    const result = await refundPodCancel({
      data: {
        podOrderId: target.row.id,
        override: target.mode === CancelMode.Override,
        reason: target.mode === CancelMode.Override ? reason : null,
      },
    }).catch(() => ({ ok: false as const, message: FAILED }));
    if (!result.ok) return result.message;
    if (result.view.otherReceipts > 0) toast.warning(OTHER_RECEIPTS);
    if (result.view.notice) toast.warning(result.view.notice);
    else toast.success(result.view.verifying ? REFUND_VERIFYING : REFUND_STARTED);
    return null;
  }

  async function submit(reason: string) {
    if (!draft) return false;
    return run(draft, reason);
  }

  if (!enabled) return null;
  if (!failure && !list.isPending && rows.length === 0) return null;
  const dialog = dialogOf(draft);

  return (
    <SectionCard icon={Ban} title={TITLE}>
      <p className="mb-3 text-sm text-muted-foreground">{DESCRIPTION}</p>
      {failure ? (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      ) : null}
      {list.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          {LOADING}
        </p>
      ) : null}
      <ul className="space-y-2">
        {rows.map((row) => (
          <CancelRow
            key={row.id}
            row={row}
            canCancel={canCancel}
            canRefund={canRefund}
            canOrderCancel={canOrderCancel}
            busy={busy}
            onPick={(mode) => setDraft({ row, mode })}
          />
        ))}
      </ul>
      <ReasonDialog
        key={`${draft?.mode ?? ""}-${draft?.row.id ?? ""}`}
        open={draft !== null}
        onOpenChange={(next) => !next && !busy && setDraft(null)}
        icon={dialog.icon}
        title={draft ? `${dialog.label}: pedido #${draft.row.orderNumber}` : dialog.label}
        description={dialog.description}
        confirmLabel={dialog.label}
        minLength={POD_CANCEL_REASON_MIN}
        maxLength={POD_CANCEL_REASON_MAX}
        destructive={draft?.mode !== CancelMode.Refund && draft?.mode !== CancelMode.Reset}
        onSubmit={submit}
      />
    </SectionCard>
  );
}

function CancelRow({
  row,
  canCancel,
  canRefund,
  canOrderCancel,
  busy,
  onPick,
}: {
  row: PodCancelRow;
  canCancel: boolean;
  canRefund: boolean;
  canOrderCancel: boolean;
  busy: boolean;
  onPick: (mode: CancelMode) => void;
}) {
  const live = row.state !== PodCancelState.Canceled;
  const requested = row.state === PodCancelState.CancelRequested;
  const orderClosed =
    row.orderStatus === OrderStatus.Cancelled || row.orderStatus === OrderStatus.Completed;
  const needsOrder = !live && !orderClosed;
  const actions = [
    live && canCancel
      ? { mode: CancelMode.Cancel, label: requested ? CHECK_LABEL : CANCEL_LABEL, icon: Ban }
      : null,
    requested && canCancel ? { mode: CancelMode.Reset, label: RESET_LABEL, icon: Undo2 } : null,
    requested && canRefund && orderClosed
      ? { mode: CancelMode.Override, label: OVERRIDE_LABEL, icon: Undo2 }
      : null,
    needsOrder && canOrderCancel ? { mode: CancelMode.Order, label: ORDER_LABEL, icon: Ban } : null,
    !live && orderClosed && canRefund
      ? { mode: CancelMode.Refund, label: REFUND_LABEL, icon: Undo2 }
      : null,
  ].filter((action) => action !== null);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm">
      <span>
        {row.orderNumber}
        <span className="block text-xs text-muted-foreground">
          {[podCancelStateLabelOf(row.state), row.referenceId].join(DETAIL_SEPARATOR)}
        </span>
        {needsOrder ? <span className="block text-xs text-foreground">{NEXT_ORDER}</span> : null}
        {requested && !orderClosed ? (
          <span className="block text-xs text-muted-foreground">{OVERRIDE_NEEDS_ORDER}</span>
        ) : null}
      </span>
      <span className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button
            key={action.mode}
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            aria-label={`${action.label}: pedido ${row.orderNumber}`}
            onClick={() => onPick(action.mode)}
          >
            <action.icon aria-hidden="true" />
            {action.label}
          </Button>
        ))}
      </span>
    </li>
  );
}
