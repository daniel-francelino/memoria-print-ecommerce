import { Link, createFileRoute, getRouteApi } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { PageHeader } from "@/components/admin/page-header";
import { can } from "@/lib/auth/actions";
import { adminHead } from "@/lib/auth/head";

const layoutRoute = getRouteApi("/admin/_app");

export const Route = createFileRoute("/admin/_app/")({
  head: adminHead("Início"),
  component: AdminHome,
});

function AdminHome() {
  const { auth } = Route.useRouteContext();
  const { pending } = layoutRoute.useLoaderData();
  const role = auth.profile?.role;
  const firstName = auth.profile?.name.split(" ")[0];

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[{ label: "Início", to: "/admin" }]}
        title={`Olá${firstName ? `, ${firstName}` : ""}`}
        description={`Perfil: ${role ? role.name : "—"}. Os módulos do backoffice vão aparecer aqui à medida que forem sendo construídos.`}
      />

      {can(auth, "users.approve") && pending > 0 ? (
        <Link
          to="/admin/users"
          className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-accent"
        >
          <span>
            <span className="block font-medium text-foreground">
              {pending === 1 ? "1 pedido de acesso" : `${pending} pedidos de acesso`} por analisar
            </span>
            <span className="mt-1 block text-sm text-muted-foreground">
              Abrir a lista de utilizadores.
            </span>
          </span>
          <ArrowRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}
