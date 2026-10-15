import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Ban, Check, ExternalLink, Pencil, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { eventKinds } from "@/components/erp/calendar/event-kinds";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { setCalendarEntryStatus } from "@/lib/erp/calendar/calendar.functions";
import { formatLongDay, formatShortDay } from "@/lib/erp/calendar/dates";
import {
  eventStatusLabels,
  type CalendarEvent,
  EventStatus,
  EventKind,
} from "@/lib/erp/calendar/types";

const openLabels: Record<string, string> = {
  order_due: "Abrir encomenda",
  order_task: "Abrir encomenda",
  fair: "Abrir feira",
  fair_setup: "Abrir feira",
  fair_deadline: "Abrir feira",
  fair_task: "Abrir feira",
  installment: "Abrir o registro",
  purchase_arrival: "Abrir compra",
};

/**
 * The summary of an event, with the way to open the record it comes from (that is where it is
 * changed). Free appointments can be completed, reopened, edited or cancelled here.
 */
export function EventDialog({
  event,
  canManage,
  onClose,
  onEdit,
}: {
  event: CalendarEvent;
  canManage: boolean;
  onClose: () => void;
  onEdit: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const kind = eventKinds[event.kind];
  const Icon = kind.icon;
  const entryId = event.kind === EventKind.Appointment ? event.id.split(":")[1] : undefined;

  async function setStatus(status: "planned" | "done" | "cancelled", message: string) {
    if (!entryId || busy) return;
    setBusy(true);
    const result = await setCalendarEntryStatus({ data: { id: entryId, status } });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success(message);
    onClose();
    await queryClient.invalidateQueries({ queryKey: ["calendar"] });
  }

  const dates =
    event.endsOn && event.endsOn !== event.startsOn
      ? `${formatLongDay(event.startsOn)} a ${formatLongDay(event.endsOn)}`
      : formatLongDay(event.startsOn);

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            {event.title}
          </DialogTitle>
          <DialogDescription>{kind.label}</DialogDescription>
        </DialogHeader>

        <dl className="space-y-2 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Quando</dt>
            <dd className="capitalize text-foreground">
              {dates}
              {event.startTime
                ? `, ${event.startTime}${event.endTime ? ` às ${event.endTime}` : ""}`
                : ""}
            </dd>
          </div>
          {event.subtitle ? (
            <div>
              <dt className="text-xs text-muted-foreground">Detalhe</dt>
              <dd className="whitespace-pre-line text-foreground">{event.subtitle}</dd>
            </div>
          ) : null}
          {event.owner ? (
            <div>
              <dt className="text-xs text-muted-foreground">Responsável</dt>
              <dd className="text-foreground">{event.owner}</dd>
            </div>
          ) : null}
          {event.visibility ? (
            <div>
              <dt className="text-xs text-muted-foreground">Visibilidade</dt>
              <dd className="text-foreground">
                {event.visibility === "personal" ? "Pessoal: só você vê" : "Equipe"}
              </dd>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{eventStatusLabels[event.status]}</Badge>
            {event.overdue ? (
              <Badge variant="outline" className="border-terracota/50 text-terracota-escura">
                Em atraso desde {formatShortDay(event.endsOn ?? event.startsOn)}
              </Badge>
            ) : null}
          </div>
        </dl>

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {event.link ? (
              <Button asChild variant="outline">
                <Link to={event.link as "/admin"} onClick={onClose}>
                  <ExternalLink aria-hidden="true" />
                  {openLabels[event.kind] ?? "Abrir"}
                </Link>
              </Button>
            ) : null}
            {entryId && canManage ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    onClose();
                    onEdit(entryId);
                  }}
                >
                  <Pencil aria-hidden="true" />
                  Editar
                </Button>
                {event.status === EventStatus.Planned ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void setStatus(EventStatus.Done, "Compromisso concluído.")}
                    >
                      <Check aria-hidden="true" />
                      Concluir
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void setStatus(EventStatus.Cancelled, "Compromisso cancelado.")
                      }
                    >
                      <Ban aria-hidden="true" />
                      Cancelar
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void setStatus(EventStatus.Planned, "Compromisso reaberto.")}
                  >
                    <RotateCcw aria-hidden="true" />
                    Reabrir
                  </Button>
                )}
              </>
            ) : null}
          </div>
          <Button type="button" variant="ghost" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
