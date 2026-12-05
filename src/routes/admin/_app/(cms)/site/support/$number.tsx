import { useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { SupportMessages } from "@/components/site/support/support-messages";
import { SupportNotesPanel } from "@/components/site/support/support-notes-panel";
import { SupportReplyForm } from "@/components/site/support/support-reply-form";
import { SupportText } from "@/components/site/support/support-texts";
import {
  SupportTicketPanel,
  SupportTicketQuickActions,
} from "@/components/site/support/support-ticket-panel";
import { PageHeader } from "@/components/shared/admin/page-header";
import { RecordUnavailable } from "@/components/shared/admin/record-unavailable";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { QueryKey } from "@/lib/shared/query-keys";
import { getSupportTicket } from "@/lib/site/support/support-admin.functions";
import {
  isSupportReplyAllowed,
  parseSupportTicketNumber,
} from "@/lib/site/support/support-admin-search";

export const Route = createFileRoute("/admin/_app/(cms)/site/support/$number")({
  head: adminHead(SupportText.Title),
  beforeLoad: ({ context, params }) => {
    requireAction(context, Action.Support.View);
    if (parseSupportTicketNumber(params.number) === null) throw notFound();
  },
  component: SupportThreadPage,
});

function SupportThreadPage() {
  const { number: raw } = Route.useParams();
  const { auth } = Route.useRouteContext();
  const number = parseSupportTicketNumber(raw) ?? 0;
  const query = useQuery({
    queryKey: [QueryKey.SupportAdminTicket, number],
    queryFn: () => getSupportTicket({ data: { number } }),
    gcTime: 0,
  });
  const back = { to: "/admin/site/support", label: SupportText.BackToInbox } as const;

  if (!query.data) return <PageSkeleton rows={4} />;
  if (!query.data.ok) {
    return (
      <RecordUnavailable
        title={
          query.data.code === "not_found" ? SupportText.NotFoundTitle : SupportText.LoadFailure
        }
        message={query.data.code === "not_found" ? SupportText.NotFoundMessage : query.data.message}
        backTo={back.to}
        backLabel={back.label}
      />
    );
  }

  const { detail } = query.data;
  const { ticket } = detail;
  const canReply = can(auth, Action.Support.Reply);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`#${ticket.number}`}
        description={ticket.subject}
        breadcrumbs={[
          { label: SupportText.SiteCrumb, to: "/admin/site" },
          { label: SupportText.Title, to: "/admin/site/support" },
          { label: `#${ticket.number}` },
        ]}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <SupportMessages messages={detail.messages} />
          <SupportTicketQuickActions detail={detail} />
          {canReply && isSupportReplyAllowed(ticket.status) ? (
            <SupportReplyForm number={ticket.number} version={ticket.version} />
          ) : null}
          {canReply && !isSupportReplyAllowed(ticket.status) ? (
            <p className="text-sm text-muted-foreground">{SupportText.ReplyClosed}</p>
          ) : null}
          <SupportNotesPanel number={ticket.number} notes={detail.notes} canWrite={canReply} />
        </div>
        <SupportTicketPanel detail={detail} />
      </div>
    </div>
  );
}
