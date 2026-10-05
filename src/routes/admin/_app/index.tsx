import { Link, createFileRoute, getRouteApi } from "@tanstack/react-router";

import { roleLabels } from "@/lib/auth/types";

const layoutRoute = getRouteApi("/admin/_app");

export const Route = createFileRoute("/admin/_app/")({
  component: AdminHome,
});

function AdminHome() {
  const { auth } = Route.useRouteContext();
  const { pending } = layoutRoute.useLoaderData();
  const role = auth.profile?.role;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-foreground">
          Olá{auth.profile?.name ? `, ${auth.profile.name}` : ""}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Perfil: {role ? roleLabels[role] : "—"}. Os módulos do backoffice vão aparecer aqui à
          medida que forem sendo construídos.
        </p>
      </div>

      {role === "admin" && pending > 0 ? (
        <Link
          to="/admin/users"
          className="block rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-accent"
        >
          <p className="font-medium text-foreground">
            {pending === 1 ? "1 pedido de acesso" : `${pending} pedidos de acesso`} por analisar
          </p>
          <p className="mt-1 text-sm text-muted-foreground">Abrir a lista de utilizadores.</p>
        </Link>
      ) : null}
    </div>
  );
}
