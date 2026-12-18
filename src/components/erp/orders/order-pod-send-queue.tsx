import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { listStuckSends, listUnsentOrders } from "@/lib/erp/pod/send-queue.functions";
import {
  blockerLabelsOf,
  describeSendResult,
  PodSendMode,
  PodSendNotice,
  POD_QUEUE_LIMIT,
  queueModeOf,
  STUCK_NOTE,
  stuckAgeLabel,
  stuckErrorLabel,
  type PodQueueRow,
} from "@/lib/erp/pod/send-queue-types";
import { resendOrderToProvider } from "@/lib/erp/pod/resend.functions";
import { sendOrderToProvider } from "@/lib/erp/pod/send.functions";
import { POD_SEND_REASON_MAX, POD_SEND_REASON_MIN, PodBlocker } from "@/lib/erp/pod/send-types";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { QueryKey } from "@/lib/shared/query-keys";

const QUEUE_TITLE = "Envio à Gelato";
const QUEUE_DESCRIPTION =
  "Pedidos já pagos que ainda não foram enviados à Gelato. O envio só acontece com o pagamento confirmado.";
const STUCK_TITLE = "Envios sem confirmação da Gelato";
const UNSENT_TITLE = "Pagos e não enviados";
const LOADING = "Carregando…";
const LOAD_ERROR = "Não foi possível carregar a fila de envio.";
const SEND_LABEL = "Enviar à Gelato";
const MANUAL_LABEL = "Enviar manualmente";
const MANUAL_TAG = "Envio manual";
const BELOW_FLOOR_TAG = "Abaixo da margem mínima";
const WAITING = "Aguardando liberação.";
const CONFIRM_DESCRIPTION =
  "O pedido será enviado à Gelato para impressão e entrega. Depois de enviado, não dá para desfazer por aqui.";
const MANUAL_DESCRIPTION =
  "O pedido não passa no envio automático, mas a equipe pode enviá-lo. O motivo fica registrado com o seu nome.";
const RESEND_LABEL = "Reenviar à Gelato";
const RESEND_DESCRIPTION =
  "O envio anterior falhou. Antes de reenviar, consultamos a Gelato pela referência anterior: se ela já tiver o pedido, nada é enviado. Reenviar cria um novo pedido na Gelato (referência com sufixo -R), e há risco de produzir o mesmo pedido duas vezes se a Gelato o aceitou sem avisar. Confirme só depois de conferir. O motivo fica registrado com o seu nome.";
const RESEND_NOTE = "O envio falhou. Reenviar exige confirmação e um motivo.";
const SEND_FAILED = "Não foi possível enviar o pedido à Gelato.";
const TRUNCATED_NOTE = `Mostrando os primeiros ${POD_QUEUE_LIMIT} pedidos, do número mais antigo ao mais novo. Resolva estes para ver os próximos.`;
const DETAIL_SEPARATOR = " · ";
const UNSENT_KEY = "unsent";
const STUCK_KEY = "stuck";

const sendLabels: Record<PodSendMode, string> = {
  [PodSendMode.Auto]: SEND_LABEL,
  [PodSendMode.Manual]: MANUAL_LABEL,
  [PodSendMode.Resend]: RESEND_LABEL,
};

type Draft = { row: PodQueueRow; mode: PodSendMode };

type ListQuery = {
  isError: boolean;
  data: { ok: boolean; message?: string } | undefined;
};

const failureOf = (query: ListQuery) => {
  if (query.isError) return LOAD_ERROR;
  if (query.data?.ok === false) return query.data.message ?? LOAD_ERROR;
  return null;
};

const toasters = {
  [PodSendNotice.Success]: toast.success,
  [PodSendNotice.Warning]: toast.warning,
  [PodSendNotice.Error]: toast.error,
};

const rowDetail = (row: PodQueueRow) =>
  [row.countryCode, row.podState, row.belowFloor ? BELOW_FLOOR_TAG : null]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR);

export function OrderPodSendQueue() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const enabled = can(auth, Action.Shop.View) && can(auth, Action.Pod.View);
  const canSend = can(auth, Action.Pod.Send);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [autoError, setAutoError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const unsent = useQuery({
    queryKey: [QueryKey.PodSendQueue, UNSENT_KEY],
    queryFn: () => listUnsentOrders(),
    enabled,
  });
  const stuck = useQuery({
    queryKey: [QueryKey.PodSendQueue, STUCK_KEY],
    queryFn: () => listStuckSends(),
    enabled,
  });
  const unsentRows = unsent.data?.ok ? unsent.data.rows : [];
  const truncated = unsent.data?.ok ? unsent.data.truncated : false;
  const stuckRows = stuck.data?.ok ? stuck.data.rows : [];
  const failure = failureOf(unsent) ?? failureOf(stuck);
  const loading = unsent.isPending || stuck.isPending;

  function close() {
    setDraft(null);
    setAutoError(null);
  }

  async function send(target: Draft, reason: string | null) {
    if (inFlight.current) return null;
    inFlight.current = true;
    setBusy(true);
    try {
      const result = await (
        target.mode === PodSendMode.Resend
          ? resendOrderToProvider({
              data: { orderId: target.row.orderId, confirmed: true, reason: reason ?? "" },
            })
          : sendOrderToProvider({
              data: {
                orderId: target.row.orderId,
                manual: target.mode === PodSendMode.Manual,
                reason,
              },
            })
      ).catch(() => ({ ok: false as const, message: SEND_FAILED }));
      const notice = describeSendResult(result);
      await queryClient.invalidateQueries({ queryKey: [QueryKey.PodSendQueue] });
      return notice;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function confirmAuto() {
    if (!draft) return true;
    const notice = await send(draft, null);
    if (!notice) return false;
    if (notice.tone === PodSendNotice.Error) {
      setAutoError(notice.message);
      return false;
    }
    toasters[notice.tone](notice.message);
    setAutoError(null);
    return true;
  }

  async function submitManual(reason: string) {
    if (!draft) return false;
    const notice = await send(draft, reason);
    if (!notice) return false;
    if (notice.tone === PodSendNotice.Error) return notice.message;
    toasters[notice.tone](notice.message);
    return null;
  }

  const resending = draft?.mode === PodSendMode.Resend;
  const reasonLabel = resending ? RESEND_LABEL : MANUAL_LABEL;

  if (!enabled) return null;
  if (!failure && !loading && unsentRows.length === 0 && stuckRows.length === 0) return null;

  return (
    <SectionCard icon={Send} title={QUEUE_TITLE}>
      <p className="mb-3 text-sm text-muted-foreground">{QUEUE_DESCRIPTION}</p>
      {failure ? (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      ) : null}
      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          {LOADING}
        </p>
      ) : null}
      {stuckRows.length > 0 ? (
        <div
          role="status"
          aria-live="polite"
          className="mt-3 space-y-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm"
        >
          <h3 className="flex items-center gap-2 font-medium text-destructive">
            <TriangleAlert className="size-4" aria-hidden="true" />
            {STUCK_TITLE}
          </h3>
          <p className="text-muted-foreground">{STUCK_NOTE}</p>
          <ul className="space-y-1">
            {stuckRows.map((row) => (
              <li key={row.orderId}>
                {row.orderNumber}
                <span className="text-xs text-muted-foreground">
                  {DETAIL_SEPARATOR}
                  {[
                    stuckAgeLabel(row.ageMinutes),
                    row.manual ? MANUAL_TAG : null,
                    stuckErrorLabel(row.lastError),
                  ]
                    .filter(Boolean)
                    .join(DETAIL_SEPARATOR)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {unsentRows.length > 0 ? (
        <div className="mt-3 space-y-2">
          <h3 className="text-sm font-medium text-foreground">{UNSENT_TITLE}</h3>
          <ul className="space-y-2">
            {unsentRows.map((row) => (
              <UnsentRow
                key={row.orderId}
                row={row}
                canSend={canSend}
                busy={busy}
                onPick={(mode) => setDraft({ row, mode })}
              />
            ))}
          </ul>
          {truncated ? <p className="text-xs text-muted-foreground">{TRUNCATED_NOTE}</p> : null}
        </div>
      ) : null}
      <ConfirmDialog
        open={draft?.mode === PodSendMode.Auto}
        onOpenChange={(open) => !open && close()}
        title={QUEUE_TITLE}
        description={
          <>
            <p>Pedido #{draft?.row.orderNumber}</p>
            <p>{CONFIRM_DESCRIPTION}</p>
            {autoError ? (
              <p role="alert" className="mt-2 text-destructive">
                {autoError}
              </p>
            ) : null}
          </>
        }
        confirmLabel={SEND_LABEL}
        busy={busy}
        onConfirm={confirmAuto}
      />
      <ReasonDialog
        key={`${draft?.mode ?? ""}-${draft?.row.orderId ?? ""}`}
        open={draft?.mode === PodSendMode.Manual || draft?.mode === PodSendMode.Resend}
        onOpenChange={(open) => !open && !busy && close()}
        icon={Send}
        title={draft ? `${reasonLabel}: pedido #${draft.row.orderNumber}` : reasonLabel}
        description={resending ? RESEND_DESCRIPTION : MANUAL_DESCRIPTION}
        confirmLabel={reasonLabel}
        minLength={POD_SEND_REASON_MIN}
        maxLength={POD_SEND_REASON_MAX}
        destructive={resending}
        onSubmit={submitManual}
      />
    </SectionCard>
  );
}

function UnsentRow({
  row,
  canSend,
  busy,
  onPick,
}: {
  row: PodQueueRow;
  canSend: boolean;
  busy: boolean;
  onPick: (mode: PodSendMode) => void;
}) {
  const mode = queueModeOf(row);
  const blockers =
    mode === PodSendMode.Auto
      ? []
      : blockerLabelsOf(
          mode === PodSendMode.Resend
            ? row.blockers.filter((code) => code !== PodBlocker.AlreadySent)
            : row.blockers,
        );
  const hasButton = canSend && mode !== null;
  const showWaiting = !hasButton && blockers.length === 0;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm">
      <span>
        {row.orderNumber}
        <span className="block text-xs text-muted-foreground">{rowDetail(row)}</span>
        {blockers.length > 0 ? (
          <ul className="list-disc pl-4 text-xs text-destructive">
            {blockers.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
        ) : null}
        {mode === PodSendMode.Resend ? (
          <span className="block text-xs text-muted-foreground">{RESEND_NOTE}</span>
        ) : null}
        {showWaiting ? (
          <span className="block text-xs text-muted-foreground">{WAITING}</span>
        ) : null}
      </span>
      {hasButton ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          aria-label={`${sendLabels[mode]}: pedido ${row.orderNumber}`}
          onClick={() => onPick(mode)}
        >
          <Send aria-hidden="true" />
          {sendLabels[mode]}
        </Button>
      ) : null}
    </li>
  );
}
