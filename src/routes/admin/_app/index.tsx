import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/page-header";
import { AttentionCards } from "@/components/dashboard/attention-cards";
import { GettingStarted } from "@/components/dashboard/getting-started";
import { MoneySummary } from "@/components/dashboard/money-summary";
import { PipelineCard } from "@/components/dashboard/pipeline-card";
import { Shortcuts } from "@/components/dashboard/shortcuts";
import { TopItems } from "@/components/dashboard/top-items";
import { WeekAgenda } from "@/components/dashboard/week-agenda";
import { can } from "@/lib/auth/actions";
import { adminHead } from "@/lib/auth/head";

const layoutRoute = getRouteApi("/admin/_app");

export const Route = createFileRoute("/admin/_app/")({
  head: adminHead("Início"),
  component: AdminHome,
});

const today = () =>
  new Intl.DateTimeFormat("pt-PT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Lisbon",
  }).format(new Date());

/**
 * The dashboard: what needs attention, what is coming, and how the month is going. Each block is built from
 * the person's own permissions and loads on its own, so one failing does not take the page down.
 */
function AdminHome() {
  const { auth } = Route.useRouteContext();
  const { pending } = layoutRoute.useLoaderData();
  const role = auth.profile?.role;
  const firstName = auth.profile?.name.split(" ")[0];

  const sees = {
    agenda: can(auth, "orders.view") || can(auth, "fairs.view") || can(auth, "payments.view"),
    pipeline: can(auth, "orders.view") || can(auth, "fairs.view"),
    money: can(auth, "reports.view"),
  };

  return (
    <div className="space-y-8">
      <PageHeader
        breadcrumbs={[{ label: "Início", to: "/admin" }]}
        title={`Olá${firstName ? `, ${firstName}` : ""}`}
        description={`${today()}. Perfil: ${role ? role.name : "—"}.`}
      />

      <AttentionCards pendingUsers={can(auth, "users.approve") ? pending : 0} />

      {sees.agenda || sees.pipeline ? (
        <div className="grid gap-8 lg:grid-cols-2">
          {sees.agenda ? <WeekAgenda /> : null}
          {sees.pipeline ? <PipelineCard /> : null}
        </div>
      ) : null}

      {sees.money ? <MoneySummary /> : null}
      {sees.money ? <TopItems /> : null}

      <Shortcuts />
      <GettingStarted />
    </div>
  );
}
