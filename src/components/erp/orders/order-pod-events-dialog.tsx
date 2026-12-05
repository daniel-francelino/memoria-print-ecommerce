import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, RotateCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/shared/admin/reason-dialog";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { listPodEvents, reprocessPodEvent } from "@/lib/erp/pod/events.functions";
import {
  PodEventState,
  POD_EVENT_REASON_MAX,
  POD_EVENT_REASON_MIN,
  isPodEventReprocessable,
  podEventStateLabelOf,
  type PodEventRow,
} from "@/lib/erp/pod/events-types";
import { QueryKey } from "@/lib/shared/query-keys";

const TITLE = "Eventos da produção";
const DESCRIPTION =
  "Histórico dos avisos que a Gelato enviou para este pedido. Só leitura; eventos que falharam podem ser reprocessados com um motivo.";
const LOADING = "Carregando…";
const EMPTY = "Nenhum evento recebido para este pedido.";
const LOAD_ERROR = "Não foi possível carregar os eventos da produção.";
const OPEN_LABEL = "Ver eventos";
const REPROCESS_LABEL = "Reprocessar";
const REPROCESS_DESCRIPTION =
  "O evento é processado de novo uma única vez. Conte por que ele deve ser reprocessado; o motivo fica registrado.";
const REPROCESSED = "Evento reprocessado.";
const REPROCESS_FAILED = "Não foi possível reprocessar. Tente de novo.";
const SEPARATOR = " · ";
const REPROCESS_STILL_FAILED =
  "Reprocessado, mas falhou de novo. O evento continua na lista; confira o pedido no portal da Gelato.";
const REASON_HINT = " Não digite dados do cliente no motivo.";

const errorLabels: Record<string, string> = {
  unknown_status: "Status desconhecido",
  unknown_type: "Tipo de evento desconhecido",
  no_content: "Evento sem conteúdo",
  env_mismatch: "Ambiente diferente",
  unknown_order: "Pedido não encontrado",
  unknown_order_pending: "Aguardando o envio ser registrado",
  pod_submitting: "Envio ainda em andamento",
  external_id_unknown: "Pedido da Gelato ainda não vinculado",
  external_id_mismatch: "Identificador da Gelato diferente",
  attempt_closed: "Envio já encerrado",
  not_forward: "Sem avanço no pedido",
  provider_order_exists: "A Gelato já tem este pedido",
  tracking_missing: "Entrega sem rastreio",
  env_unverified: "Ambiente não informado",
  exception_opened: "Ocorrência aberta",
  tracking_skipped: "Rastreio não registrado",
  error: "Falha ao processar",
};

const errorLabelOf = (code: string | null) => (code ? (errorLabels[code] ?? null) : null);

const loadFailureOf = (query: {
  isError: boolean;
  data: { ok: boolean; message?: string } | undefined;
}) => {
  if (query.isError) return LOAD_ERROR;
  if (query.data?.ok === false) return query.data.message ?? LOAD_ERROR;
  return null;
};

const detailOf = (event: PodEventRow) =>
  [
    event.status ?? event.type,
    podEventStateLabelOf(event.state),
    `${event.attempts} tentativa(s)`,
    event.reprocess_count > 0 ? `${event.reprocess_count} reprocessamento(s)` : null,
    new Date(event.received_at).toLocaleString("pt-BR"),
  ]
    .filter(Boolean)
    .join(SEPARATOR);

export function OrderPodEventsDialog({
  orderId,
  orderNumber,
  canReprocess,
}: {
  orderId: string;
  orderNumber: string;
  canReprocess: boolean;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<PodEventRow | null>(null);
  const history = useQuery({
    queryKey: [QueryKey.PodEvents, orderId],
    queryFn: () => listPodEvents({ data: { orderId } }),
    enabled: open,
  });
  const events = history.data?.ok ? history.data.events : [];
  const failure = loadFailureOf(history);

  async function reprocess(reason: string) {
    if (!target) return false;
    const result = await reprocessPodEvent({
      data: { eventId: target.id, attempts: target.attempts, reason },
    }).catch(() => ({ ok: false as const, message: REPROCESS_FAILED }));
    if (!result.ok) return result.message;
    await queryClient.invalidateQueries({ queryKey: [QueryKey.PodEvents, orderId] });
    if (result.state === PodEventState.Failed) return REPROCESS_STILL_FAILED;
    toast.success(REPROCESSED);
    return null;
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={`${OPEN_LABEL}: Pedido #${orderNumber}`}
        onClick={() => setOpen(true)}
      >
        <History aria-hidden="true" />
        {OPEN_LABEL}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{`${TITLE}: Pedido #${orderNumber}`}</DialogTitle>
            <DialogDescription>{DESCRIPTION}</DialogDescription>
          </DialogHeader>
          {failure ? (
            <p role="alert" className="text-sm text-destructive">
              {failure}
            </p>
          ) : null}
          {history.isPending ? (
            <p role="status" className="text-sm text-muted-foreground">
              {LOADING}
            </p>
          ) : null}
          {!failure && !history.isPending && events.length === 0 ? (
            <p role="status" className="text-sm text-muted-foreground">
              {EMPTY}
            </p>
          ) : null}
          <ul className="max-h-80 space-y-2 overflow-y-auto">
            {events.map((event) => (
              <li
                key={event.id}
                className="space-y-1 rounded-xl border border-border bg-background p-3 text-sm"
              >
                <span className="block text-xs text-muted-foreground">{detailOf(event)}</span>
                {errorLabelOf(event.last_error) ? (
                  <span className="block text-xs">{errorLabelOf(event.last_error)}</span>
                ) : null}
                {canReprocess && isPodEventReprocessable(event.state) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setTarget(event)}
                  >
                    <RotateCw aria-hidden="true" />
                    {REPROCESS_LABEL}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
      <ReasonDialog
        key={target?.id ?? ""}
        open={target !== null}
        onOpenChange={(next) => !next && setTarget(null)}
        icon={RotateCw}
        title={`${REPROCESS_LABEL}: Pedido #${orderNumber}`}
        description={`${REPROCESS_DESCRIPTION}${REASON_HINT}`}
        confirmLabel={REPROCESS_LABEL}
        minLength={POD_EVENT_REASON_MIN}
        maxLength={POD_EVENT_REASON_MAX}
        destructive={false}
        onSubmit={reprocess}
      />
    </>
  );
}
