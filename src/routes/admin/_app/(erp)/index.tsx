import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { AttentionCards } from "@/components/erp/dashboard/attention-cards";
import { MoneySummary } from "@/components/erp/dashboard/money-summary";
import { PipelineCard } from "@/components/erp/dashboard/pipeline-card";
import { TopItems } from "@/components/erp/dashboard/top-items";
import { WeekAgenda } from "@/components/erp/dashboard/week-agenda";
import { Action, can } from "@/lib/shared/auth/actions";
import { adminHead } from "@/lib/shared/auth/head";
import { LOCALE } from "@/lib/shared/format";

const layoutRoute = getRouteApi("/admin/_app");

export const Route = createFileRoute("/admin/_app/(erp)/")({
  head: adminHead("Início"),
  component: AdminHome,
});

const today = () =>
  new Intl.DateTimeFormat(LOCALE, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Lisbon",
  }).format(new Date());

function AdminHome() {
  const { auth } = Route.useRouteContext();
  const { pending } = layoutRoute.useLoaderData();
  const role = auth.profile?.role;
  const firstName = auth.profile?.name.split(" ")[0];

  const sees = {
    agenda:
      can(auth, Action.Orders.View) ||
      can(auth, Action.Fairs.View) ||
      can(auth, Action.Payments.View),
    pipeline: can(auth, Action.Orders.View) || can(auth, Action.Fairs.View),
    money: can(auth, Action.Reports.View),
  };

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumbs={[{ label: "Início", to: "/admin" }]}
        title={`Olá${firstName ? `, ${firstName}` : ""}`}
        description={`${today()}. Perfil: ${role ? role.name : "—"}.`}
      />

      <AttentionCards pendingUsers={can(auth, Action.Users.Approve) ? pending : 0} />

      {sees.agenda || sees.pipeline ? (
        <div className="grid gap-8 lg:grid-cols-2">
          {sees.agenda ? <WeekAgenda /> : null}
          {sees.pipeline ? <PipelineCard /> : null}
        </div>
      ) : null}

      {sees.money ? <MoneySummary /> : null}
      {sees.money ? <TopItems /> : null}
    </div>
  );
}
