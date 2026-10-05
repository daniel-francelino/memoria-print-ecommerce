import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { FileQuestion, TriangleAlert } from "lucide-react";

import { AppSidebar } from "@/components/admin/app-sidebar";
import { EmptyState } from "@/components/admin/empty-state";
import { AppBreadcrumbs, BreadcrumbProvider } from "@/components/admin/page-header";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { can } from "@/lib/auth/actions";
import { adminHead } from "@/lib/auth/head";
import { blockedDestination } from "@/lib/auth/redirect";
import { getAuthState } from "@/lib/auth/session.functions";
import { getPendingCount } from "@/lib/auth/users.functions";
import { useSessionWatch } from "@/lib/auth/use-session-watch";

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
  notFoundComponent: AdminNotFound,
  errorComponent: AdminError,
  component: AdminLayout,
});

function AdminLayout() {
  const { auth } = Route.useRouteContext();
  const { pending } = Route.useLoaderData();
  useSessionWatch();

  return (
    <BreadcrumbProvider>
      <SidebarProvider>
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          Saltar para o conteúdo
        </a>

        <AppSidebar auth={auth} counters={{ pendingUsers: pending }} />

        <SidebarInset>
          <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-4 backdrop-blur">
            <SidebarTrigger aria-label="Abrir ou fechar a barra lateral" />
            <Separator orientation="vertical" className="h-5" />
            <AppBreadcrumbs />
            <NotificationBell />
          </header>

          <main
            id="main-content"
            tabIndex={-1}
            className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8"
          >
            <Outlet />
          </main>
        </SidebarInset>

        <Toaster position="top-right" />
      </SidebarProvider>
    </BreadcrumbProvider>
  );
}

function AdminNotFound() {
  return (
    <EmptyState
      icon={FileQuestion}
      title="Página não encontrada"
      description="Esta página não existe ou foi movida."
      action={
        <Button asChild>
          <Link to="/admin">Voltar ao início</Link>
        </Button>
      }
    />
  );
}

function AdminError({ error, reset }: ErrorComponentProps) {
  console.error(error);
  return (
    <EmptyState
      icon={TriangleAlert}
      title="Algo correu mal"
      description="Não foi possível carregar esta página. Tente novamente; se continuar, fale com a equipa."
      action={<Button onClick={reset}>Tentar novamente</Button>}
    />
  );
}
