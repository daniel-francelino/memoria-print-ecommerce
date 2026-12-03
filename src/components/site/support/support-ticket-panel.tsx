import { LockOpen, UserCheck, UserMinus, XCircle } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { DetailRow } from "@/components/shared/admin/detail-row";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime } from "@/lib/shared/format";
import {
  assignSupportTicket,
  closeSupportTicket,
  reopenSupportTicket,
} from "@/lib/site/support/support-admin.functions";
import {
  supportEventLabels,
  type SupportAdminTicket,
} from "@/lib/site/support/support-admin-types";
import {
  SupportStatus,
  supportCategoryLabels,
  supportRequestKindLabels,
} from "@/lib/site/support/support-types";
import { SupportStatusBadge } from "./support-badges";
import { SupportText } from "./support-texts";
import { useSupportAction } from "./use-support-action";

type Ticket = SupportAdminTicket["ticket"];

function Details({ ticket }: { ticket: Ticket }) {
  return (
    <SectionCard title={SupportText.DetailsTitle}>
      <dl className="space-y-2 text-sm">
        <DetailRow
          label={SupportText.ColStatus}
          value={<SupportStatusBadge status={ticket.status} />}
        />
        <DetailRow
          label={SupportText.CustomerEmail}
          value={<span className="break-all">{ticket.customerEmail ?? "-"}</span>}
        />
        <DetailRow label={SupportText.CustomerLocale} value={ticket.locale} />
        <DetailRow
          label={SupportText.CategoryLabel}
          value={supportCategoryLabels[ticket.category]}
        />
        {ticket.requestKind ? (
          <DetailRow
            label={SupportText.KindLabel}
            value={supportRequestKindLabels[ticket.requestKind]}
          />
        ) : null}
        {ticket.orderNumber ? (
          <DetailRow label={SupportText.OrderLabel} value={ticket.orderNumber} />
        ) : null}
        <DetailRow label={SupportText.CreatedLabel} value={formatDateTime(ticket.createdAt)} />
        <DetailRow label={SupportText.UpdatedLabel} value={formatDateTime(ticket.updatedAt)} />
        {ticket.closedAt ? (
          <DetailRow label={SupportText.ClosedLabel} value={formatDateTime(ticket.closedAt)} />
        ) : null}
      </dl>
    </SectionCard>
  );
}

function AssignBox({ ticket }: { ticket: Ticket }) {
  const auth = useAuth();
  const { busy, run } = useSupportAction();
  const userId = auth.user?.id ?? null;
  const [confirming, setConfirming] = useState(false);
  const assigned = ticket.assigneeName !== null || ticket.assignedToMe;
  const takesOver = !ticket.assignedToMe && ticket.assigneeName !== null;

  const assign = (assigneeId: string | null) =>
    run(
      () => assignSupportTicket({ data: { number: ticket.number, assigneeId } }),
      SupportText.Assigned,
    );

  return (
    <SectionCard title={SupportText.AssignTitle}>
      <p className="text-sm text-foreground">
        <span className="text-muted-foreground">{SupportText.CurrentAssignee}: </span>
        {ticket.assignedToMe
          ? SupportText.AssignedToMe
          : (ticket.assigneeName ?? SupportText.NoAssignee)}
      </p>
      <div className="flex flex-wrap gap-2">
        {!ticket.assignedToMe && userId ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => (takesOver ? setConfirming(true) : void assign(userId))}
          >
            <UserCheck aria-hidden />
            {SupportText.AssignMe}
          </Button>
        ) : null}
        {assigned ? (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void assign(null)}>
            <UserMinus aria-hidden />
            {SupportText.AssignNone}
          </Button>
        ) : null}
      </div>
      {userId ? (
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={SupportText.AssignTakeOverTitle}
          description={SupportText.AssignTakeOverDescription(
            ticket.assigneeName ?? SupportText.NoAssignee,
          )}
          confirmLabel={SupportText.AssignTakeOverAction}
          busy={busy}
          onConfirm={() => assign(userId)}
        />
      ) : null}
    </SectionCard>
  );
}

function StatusActions({ ticket }: { ticket: Ticket }) {
  const { busy, run } = useSupportAction();
  const [open, setOpen] = useState(false);
  const closed = ticket.status === SupportStatus.Closed;
  const text = closed
    ? {
        title: SupportText.ReopenTitle,
        description: SupportText.ReopenDescription,
        label: SupportText.ReopenAction,
        done: SupportText.Reopened,
      }
    : {
        title: SupportText.CloseTitle,
        description: SupportText.CloseDescription,
        label: SupportText.CloseAction,
        done: SupportText.Closed,
      };

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        {closed ? <LockOpen aria-hidden /> : <XCircle aria-hidden />}
        {text.label}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={text.title}
        description={text.description}
        confirmLabel={text.label}
        destructive={!closed}
        busy={busy}
        onConfirm={() =>
          run(
            () =>
              (closed ? reopenSupportTicket : closeSupportTicket)({
                data: { number: ticket.number, version: ticket.version },
              }),
            text.done,
          )
        }
      />
    </>
  );
}

export function SupportTicketPanel({ detail }: { detail: SupportAdminTicket }) {
  const auth = useAuth();
  const { ticket, events } = detail;
  return (
    <div className="space-y-4">
      <Details ticket={ticket} />
      {can(auth, Action.Support.Reply) ? <AssignBox ticket={ticket} /> : null}
      {can(auth, Action.Support.Close) ? <StatusActions ticket={ticket} /> : null}
      <SectionCard title={SupportText.EventsTitle}>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">{SupportText.NoEvents}</p>
        ) : (
          <ol className="space-y-2 text-sm">
            {events.map((event) => (
              <li key={event.id} className="flex flex-col">
                <span className="text-foreground">
                  {supportEventLabels[event.kind]}
                  {event.actorName ? ` · ${event.actorName}` : ""}
                </span>
                <time dateTime={event.createdAt} className="text-xs text-muted-foreground">
                  {formatDateTime(event.createdAt)}
                </time>
              </li>
            ))}
          </ol>
        )}
      </SectionCard>
    </div>
  );
}
