import { useQuery } from "@tanstack/react-query";
import { LockOpen, XCircle } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { DetailRow } from "@/components/shared/admin/detail-row";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Label } from "@/components/shared/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  assignSupportTicket,
  closeSupportTicket,
  listSupportAssignees,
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

const NO_ASSIGNEE = "none";
const ASSIGNEES_STALE_MS = 60_000;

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
  const [target, setTarget] = useState<string | null>(null);
  const heldByOther = !ticket.assignedToMe && ticket.assigneeName !== null;
  const assignees = useQuery({
    queryKey: [QueryKey.SupportAdminAssignees],
    queryFn: () => listSupportAssignees(),
    staleTime: ASSIGNEES_STALE_MS,
  });
  const people = assignees.data?.ok ? assignees.data.assignees : [];
  const canAssign = can(auth, Action.Support.Reply);
  const loadFailed = assignees.isError || (assignees.data !== undefined && !assignees.data.ok);
  const reasonId = `support-assignee-reason-${ticket.number}`;
  const targetName =
    people.find((person) => person.id === target)?.name || SupportText.AssigneeUnnamed;

  const assign = (assigneeId: string | null) =>
    run(
      () => assignSupportTicket({ data: { number: ticket.number, assigneeId } }),
      SupportText.Assigned,
    );

  const choose = (value: string) => {
    if (value === NO_ASSIGNEE) return void assign(null);
    if (value === ticket.assigneeId) return;
    if (heldByOther) return setTarget(value);
    void assign(value);
  };

  return (
    <SectionCard title={SupportText.AssignTitle}>
      <p className="text-sm text-foreground">
        <span className="text-muted-foreground">{SupportText.CurrentAssignee}: </span>
        {ticket.assignedToMe
          ? SupportText.AssignedToMe
          : (ticket.assigneeName ?? SupportText.NoAssignee)}
      </p>
      <div className="space-y-1.5">
        <Label htmlFor={`support-assignee-${ticket.number}`}>{SupportText.AssignLabel}</Label>
        <Select
          value={ticket.assigneeId ?? ""}
          onValueChange={choose}
          disabled={busy || assignees.isPending || !canAssign || loadFailed}
        >
          <SelectTrigger
            id={`support-assignee-${ticket.number}`}
            aria-describedby={!canAssign || loadFailed ? reasonId : undefined}
          >
            <SelectValue
              placeholder={
                assignees.isPending
                  ? SupportText.AssigneesLoading
                  : SupportText.AssignSelectPlaceholder
              }
            />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_ASSIGNEE}>{SupportText.AssignNone}</SelectItem>
            {people.map((person) => (
              <SelectItem key={person.id} value={person.id}>
                {person.name || SupportText.AssigneeUnnamed}
                {person.id === userId ? ` ${SupportText.AssignSelf}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!canAssign ? (
          <p id={reasonId} className="text-sm text-muted-foreground">
            {SupportText.AssignNoPermission}
          </p>
        ) : loadFailed ? (
          <div id={reasonId} className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-destructive">
              {SupportText.AssigneesFailure}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={assignees.isFetching}
              onClick={() => void assignees.refetch()}
            >
              {SupportText.AssigneesRetry}
            </Button>
          </div>
        ) : null}
      </div>
      {userId ? (
        <ConfirmDialog
          open={target !== null}
          onOpenChange={(open) => !open && setTarget(null)}
          title={SupportText.AssignTakeOverTitle}
          description={SupportText.AssignTakeOverDescription(
            ticket.assigneeName ?? SupportText.NoAssignee,
            target === userId ? SupportText.AssignedToMe.toLowerCase() : targetName,
          )}
          confirmLabel={SupportText.AssignTakeOverAction}
          busy={busy}
          onConfirm={() => assign(target)}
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

function TicketActions({ ticket }: { ticket: Ticket }) {
  const auth = useAuth();
  return (
    <>
      {can(auth, Action.Support.Reply) ? <AssignBox ticket={ticket} /> : null}
      {can(auth, Action.Support.Close) ? <StatusActions ticket={ticket} /> : null}
    </>
  );
}

export function SupportTicketQuickActions({ detail }: { detail: SupportAdminTicket }) {
  const { ticket } = detail;
  return (
    <div className="space-y-4 lg:hidden">
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {SupportText.ColStatus}: <SupportStatusBadge status={ticket.status} />
      </p>
      <TicketActions ticket={ticket} />
    </div>
  );
}

export function SupportTicketPanel({ detail }: { detail: SupportAdminTicket }) {
  const { ticket, events } = detail;
  return (
    <div className="space-y-4">
      <Details ticket={ticket} />
      <div className="hidden space-y-4 lg:block">
        <TicketActions ticket={ticket} />
      </div>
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
