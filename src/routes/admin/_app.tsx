import { Link, Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import logoMemoria from "@/assets/logo-memoria-transparent.png";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { Button } from "@/components/ui/button";
import { adminHead } from "@/lib/auth/head";
import { blockedDestination } from "@/lib/auth/redirect";
import { can } from "@/lib/auth/actions";
import { getAuthState } from "@/lib/auth/session.functions";
import { useSignOut } from "@/lib/auth/use-sign-out";
import { getPendingCount } from "@/lib/auth/users.functions";

/** Protected layout: only approved accounts with a role get in. */
export const Route = createFileRoute("/admin/_app")({
  head: adminHead("Backoffice"),
  beforeLoad: async ({ location }) => {
    const auth = await getAuthState();
    const destination = blockedDestination(auth);

    if (destination === "/admin/login") {
      throw redirect({ to: "/admin/login", search: { redirect: location.href } });
    }
    if (destination) throw redirect({ to: destination });

    return { auth };
  },
  loader: async ({ context }) => ({
    pending: can(context.auth, "users.approve") ? await getPendingCount() : 0,
  }),
  component: AdminLayout,
});

const navLink =
  "rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground";

function AdminLayout() {
  const { auth } = Route.useRouteContext();
  const { pending } = Route.useLoaderData();
  const signOut = useSignOut();
  const canSeeUsers = can(auth, "users.view");
  const canManageRoles = can(auth, "roles.manage");

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link to="/admin" aria-label="Memoria Print — início do backoffice">
            <img src={logoMemoria} alt="Memoria Print" className="h-10 w-auto" />
          </Link>

          <nav className="flex flex-1 flex-wrap items-center gap-1" aria-label="Principal">
            <Link
              to="/admin"
              activeOptions={{ exact: true }}
              className={navLink}
              activeProps={{ className: "text-foreground font-medium" }}
            >
              Início
            </Link>
            {canSeeUsers ? (
              <Link
                to="/admin/users"
                className={navLink}
                activeProps={{ className: "text-foreground font-medium" }}
              >
                Utilizadores
                {pending > 0 ? (
                  <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                    {pending}
                  </span>
                ) : null}
              </Link>
            ) : null}
            {canManageRoles ? (
              <Link
                to="/admin/roles"
                className={navLink}
                activeProps={{ className: "text-foreground font-medium" }}
              >
                Perfis
              </Link>
            ) : null}
          </nav>

          <div className="flex items-center gap-2">
            <NotificationBell />
            <Link
              to="/admin/profile"
              className="max-w-40 truncate text-sm text-foreground hover:underline"
            >
              {auth.profile?.name || auth.user?.email}
            </Link>
            <Button variant="outline" size="sm" onClick={signOut}>
              Sair
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
