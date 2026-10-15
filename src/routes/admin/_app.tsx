import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { FileQuestion, TriangleAlert } from "lucide-react";
import { useRouterState } from "@tanstack/react-router";

import { AppSidebar } from "@/components/shared/admin/app-sidebar";
import { inSiteSpace } from "@/components/shared/admin/nav-config";
import { SpaceSwitcher } from "@/components/shared/admin/space-switcher";
import { PwaInstallBanner } from "@/components/shared/admin/pwa-install-banner";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { AppBreadcrumbs, BreadcrumbProvider } from "@/components/shared/admin/page-header";
import { NotificationBell } from "@/components/shared/notifications/notification-bell";
import { Button } from "@/components/shared/ui/button";
import { Separator } from "@/components/shared/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/shared/ui/sidebar";
import { Toaster } from "@/components/shared/ui/sonner";
import { can } from "@/lib/shared/auth/actions";
import { rememberAuth, reusableAuth } from "@/lib/shared/auth/auth-cache";
import { adminHead } from "@/lib/shared/auth/head";
import { blockedDestination } from "@/lib/shared/auth/redirect";
import { getAuthState } from "@/lib/shared/auth/session.functions";
import { getPendingCount } from "@/lib/shared/auth/users.functions";
import { countCustomRequests } from "@/lib/cms/requests/requests.functions";
import { useSessionWatch } from "@/lib/shared/auth/use-session-watch";

/** Protected layout: only approved accounts with a role get in. */
export const Route = createFileRoute("/admin/_app")({
  head: adminHead("Backoffice"),
  beforeLoad: async ({ location, cause }) => {
    const auth = reusableAuth(location.pathname, cause) ?? (await getAuthState());
    const destination = blockedDestination(auth);

    if (destination === "/admin/login") {
      throw redirect({ to: "/admin/login", search: { redirect: location.href } });
    }
    if (destination) throw redirect({ to: destination });

    rememberAuth(location.pathname, auth);
    return { auth };
  },
  // The count of access requests only changes when someone decides one, which refreshes it.
  staleTime: 30_000,
  loader: async ({ context }) => {
    const [pending, requests] = await Promise.all([
      can(context.auth, "users.approve") ? getPendingCount() : 0,
      // Custom requests waiting for an answer, to show on the Site menu.
      can(context.auth, "site.requests") ? countCustomRequests().catch(() => null) : null,
    ]);
    return {
      pending,
      newRequests: requests?.ok ? (requests.counts.new ?? 0) : 0,
    };
  },
  notFoundComponent: AdminNotFound,
  errorComponent: AdminError,
  component: AdminLayout,
});

function AdminLayout() {
  const { auth } = Route.useRouteContext();
  const { pending, newRequests } = Route.useLoaderData();
  useSessionWatch();
  // The point of sale is a full-screen space: no sidebar or top bar, only its own header. The site
  // preview is full screen too: it shows the public site, not the backoffice. The shell follows the
  // routes that are on screen, not the address: while the next screen loads the address already
  // changed but the old page is still there, and switching the shell early flashed it broken.
  const inSite = useRouterState({ select: (state) => inSiteSpace(state.location.pathname) });
  const fullScreen = useRouterState({
    select: (state) =>
      state.matches.some(
        (match) =>
          match.routeId.startsWith("/admin/_app/(pdv)/pos") ||
          match.routeId.startsWith("/admin/_app/(cms)/site/preview/"),
      ),
  });
  if (fullScreen) {
    return (
      <>
        <main id="main-content" tabIndex={-1} className="outline-none">
          <Outlet />
        </main>
        <Toaster position="top-center" />
      </>
    );
  }

  return (
    <BreadcrumbProvider>
      <SidebarProvider>
        <a
          href="#main-content"
          className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          Saltar para o conteúdo
        </a>

        <AppSidebar auth={auth} counters={{ pendingUsers: pending, newRequests }} />

        <SidebarInset>
          <header className="sticky top-0 z-10 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-2 border-b border-border bg-background/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur pointer-coarse:h-[calc(4rem+env(safe-area-inset-top))]">
            <SidebarTrigger aria-label="Abrir ou fechar a barra lateral" />
            <Separator orientation="vertical" className="h-5" />
            <AppBreadcrumbs />
            <SpaceSwitcher />
            <NotificationBell />
          </header>

          <main
            id="main-content"
            tabIndex={-1}
            data-space={inSite ? "site" : undefined}
            className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none sm:px-6 sm:py-8"
          >
            <Outlet />
          </main>
        </SidebarInset>

        <PwaInstallBanner />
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
    <section
      role="alert"
      className="flex min-h-[calc(100dvh-12rem)] items-center justify-center py-8"
    >
      <div className="flex w-full max-w-xl flex-col items-center rounded-3xl border border-border bg-card px-6 py-10 text-center shadow-sm sm:px-10 sm:py-12">
        <div className="mb-5 flex size-14 items-center justify-center rounded-full bg-areia-escura text-argila">
          <TriangleAlert className="size-7" aria-hidden />
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          A página não abriu
        </p>
        <h1 className="mt-2 heading-section font-semibold tracking-tight text-foreground sm:text-3xl">
          Algo correu mal
        </h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
          Não foi possível carregar esta página. Tente novamente; se o problema continuar, fale com
          a equipe.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button onClick={reset}>Tentar novamente</Button>
          <Button asChild variant="outline">
            <Link to="/admin">Voltar ao início</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
