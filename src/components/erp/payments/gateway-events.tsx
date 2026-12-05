import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/shared/ui/button";
import { listGatewayEvents, reprocessEvent } from "@/lib/erp/payments/gateway/events.functions";
import { gatewayEventStateLabels, type GatewayEventRow } from "@/lib/erp/payments/types";
import { formatDateTime } from "@/lib/shared/format";
import { GatewayEventState } from "@/lib/shared/payments/records";
import { QueryKey } from "@/lib/shared/query-keys";

const LOAD_ERROR = "Não foi possível carregar os eventos do gateway.";
const REPROCESS_ERROR = "Não foi possível reprocessar o evento.";
const ALL_STATES = "all";
const attemptsLabel = (count: number) => `${count} ${count === 1 ? "tentativa" : "tentativas"}`;

const stateFilters = [
  { value: ALL_STATES, label: "Todos" },
  { value: GatewayEventState.Failed, label: gatewayEventStateLabels[GatewayEventState.Failed] },
  {
    value: GatewayEventState.Processing,
    label: gatewayEventStateLabels[GatewayEventState.Processing],
  },
  { value: GatewayEventState.Received, label: gatewayEventStateLabels[GatewayEventState.Received] },
  {
    value: GatewayEventState.Processed,
    label: gatewayEventStateLabels[GatewayEventState.Processed],
  },
  { value: GatewayEventState.Ignored, label: gatewayEventStateLabels[GatewayEventState.Ignored] },
] as const;

type StateFilter = (typeof stateFilters)[number]["value"];

const REPROCESSABLE: ReadonlySet<GatewayEventState> = new Set([
  GatewayEventState.Received,
  GatewayEventState.Processing,
  GatewayEventState.Failed,
]);

export function GatewayEventsPanel() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<StateFilter>(GatewayEventState.Failed);
  const [busy, setBusy] = useState<string | null>(null);

  const query = useQuery({
    queryKey: [QueryKey.PaymentGatewayEvents, filter],
    queryFn: () => listGatewayEvents({ data: filter === ALL_STATES ? {} : { state: filter } }),
  });

  const rows = query.data?.ok ? query.data.rows : [];
  const failure = query.isError
    ? LOAD_ERROR
    : query.data && !query.data.ok
      ? query.data.message
      : null;

  const reprocess = async (id: string) => {
    setBusy(id);
    try {
      const result = await reprocessEvent({ data: { eventId: id } });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if (result.state === GatewayEventState.Failed) toast.error(REPROCESS_ERROR);
      else toast.success(`Evento: ${gatewayEventStateLabels[result.state].toLowerCase()}.`);
      await queryClient.invalidateQueries({ queryKey: [QueryKey.PaymentGatewayEvents] });
      await queryClient.invalidateQueries({ queryKey: [QueryKey.PaymentExceptions] });
    } catch {
      toast.error(REPROCESS_ERROR);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por estado">
        {stateFilters.map((item) => (
          <Button
            key={item.value}
            type="button"
            size="sm"
            variant={filter === item.value ? "default" : "outline"}
            aria-pressed={filter === item.value}
            onClick={() => setFilter(item.value)}
          >
            {item.label}
          </Button>
        ))}
      </div>
      <EventsBody
        pending={query.isPending}
        failure={failure}
        onRetry={() => void query.refetch()}
        rows={rows}
        busy={busy}
        onReprocess={(id) => void reprocess(id)}
      />
    </div>
  );
}

function EventsBody({
  pending,
  failure,
  onRetry,
  rows,
  busy,
  onReprocess,
}: {
  pending: boolean;
  failure: string | null;
  onRetry: () => void;
  rows: GatewayEventRow[];
  busy: string | null;
  onReprocess: (id: string) => void;
}) {
  if (failure) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p className="text-destructive">{failure}</p>
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          Tentar de novo
        </Button>
      </div>
    );
  }
  if (pending) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Nenhum evento neste estado.</p>;
  }
  return (
    <ul className="space-y-2">
      {rows.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-sm"
        >
          <span className="text-foreground">
            {item.type}
            <span className="block text-xs text-muted-foreground">
              {[
                gatewayEventStateLabels[item.state],
                attemptsLabel(item.attempts),
                formatDateTime(item.receivedAt),
              ].join(" · ")}
            </span>
            {item.errorLabel ? (
              <span className="block text-xs text-destructive">{item.errorLabel}</span>
            ) : null}
          </span>
          {REPROCESSABLE.has(item.state) ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy !== null}
              aria-label={`Reprocessar evento ${item.type}`}
              onClick={() => onReprocess(item.id)}
            >
              <RotateCw aria-hidden="true" />
              {busy === item.id ? "Reprocessando…" : "Reprocessar"}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
