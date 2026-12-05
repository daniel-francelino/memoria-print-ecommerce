import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  CircleAlert,
  CircleCheck,
  Compass,
  ExternalLink,
  FileText,
  Inbox,
  LifeBuoy,
  Library,
  ListTree,
  PanelsTopLeft,
  LayoutGrid,
  ListChecks,
  Navigation,
  PenLine,
  Rocket,
  Search,
  Settings2,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { SupportText } from "@/components/site/support/support-texts";
import { LoaderError } from "@/components/cms/common/loader-error";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { SiteIssues } from "@/components/cms/publishing/site-issues";
import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { formatDateTime } from "@/lib/shared/format";
import { changeLocation } from "@/lib/cms/common/locations";
import { listCustomRequests } from "@/lib/cms/requests/requests.functions";
import { getSupportOpenCount } from "@/lib/site/support/support-admin.functions";
import { getSiteOverview } from "@/lib/cms/settings/site.functions";
import { changeLabels, type SiteOverview } from "@/lib/shared/content/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { QueryKey } from "@/lib/shared/query-keys";

export const Route = createFileRoute("/admin/_app/(cms)/site/")({
  head: adminHead("Site"),
  beforeLoad: ({ context }) => requireAction(context, Action.Site.View),
  loader: () => getSiteOverview(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: SiteOverviewPage,
});

const SHORTCUTS = [
  { to: "/admin/site/pages", label: "Páginas", icon: FileText, action: Action.Site.View },
  { to: "/admin/site/menus", label: "Menus", icon: ListTree, action: Action.Site.View },
  {
    to: "/admin/site/layouts",
    label: "Cabeçalhos e rodapés",
    icon: PanelsTopLeft,
    action: Action.Site.View,
  },
  {
    to: "/admin/site/library",
    label: "Biblioteca de blocos",
    icon: Library,
    action: Action.Site.View,
  },
  {
    to: "/admin/site/catalog",
    label: "Vitrine do catálogo",
    icon: LayoutGrid,
    action: Action.Site.Catalog,
  },
  {
    to: "/admin/site/requests",
    label: "Pedidos de personalizado",
    icon: Inbox,
    action: Action.Site.Requests,
  },
  { to: "/admin/site/seo", label: "SEO", icon: Search, action: Action.Site.View },
  { to: "/admin/site/settings", label: "Configurações", icon: Settings2, action: Action.Site.View },
  { to: "/admin/site/publications", label: "Publicações", icon: Rocket, action: Action.Site.View },
] as const;

function Card({
  title,
  icon: Icon,
  id,
  children,
}: {
  title: string;
  icon: LucideIcon;
  id?: string;
  children: ReactNode;
}) {
  return (
    <SectionCard className="scroll-mt-20 space-y-3" id={id}>
      <h2 className="flex items-center gap-2 heading-card text-foreground">
        <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </SectionCard>
  );
}

function SiteOverviewPage() {
  const result = Route.useLoaderData();
  const { auth } = Route.useRouteContext();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Site"
        description="Conteúdo do site público: o que está publicado e o que falta publicar."
        breadcrumbs={[{ label: "Site" }]}
        actions={
          <>
            <Button asChild variant="outline">
              <a href="/" target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden />
                Ver site
              </a>
            </Button>
            <PublishButton />
          </>
        }
      />

      {!result.ok ? (
        <LoaderError title="Não foi possível carregar o estado do site" message={result.message} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Versão publicada" icon={Rocket}>
            {result.overview.latest ? (
              <div className="space-y-1 text-sm">
                <p className="text-foreground">
                  Versão nº {result.overview.latest.number}, publicada em{" "}
                  {formatDateTime(result.overview.latest.publishedAt)}
                  {result.overview.latest.publishedByName
                    ? ` por ${result.overview.latest.publishedByName}`
                    : ""}
                  .
                </p>
                {result.overview.latest.note ? (
                  <p className="text-muted-foreground">«{result.overview.latest.note}»</p>
                ) : null}
                {result.overview.scheduled ? (
                  <p className="rounded-xl bg-amarelo/15 px-3 py-2 text-foreground">
                    A versão nº {result.overview.scheduled.number} está agendada: entra no ar em{" "}
                    {formatDateTime(result.overview.scheduled.liveFrom)}. Até lá o site mostra a
                    versão anterior.
                  </p>
                ) : null}
                <Link
                  to="/admin/site/publications"
                  className="inline-block pt-1 text-azul underline-offset-4 hover:underline"
                >
                  Ver histórico ({result.overview.releasesCount})
                </Link>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  Ainda não há nenhuma versão publicada.
                </p>
                <PublishButton
                  label="Rever e fazer a primeira publicação"
                  variant="outline"
                  showCount={false}
                />
              </div>
            )}
          </Card>

          <Card title="Alterações não publicadas" icon={PenLine}>
            {result.overview.pendingChanges.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-foreground">
                <CircleCheck className="size-4 text-cacto" aria-hidden />
                Tudo publicado: o conteúdo salvo é igual ao da última versão.
              </p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {result.overview.pendingChanges.map((key) => (
                  <li key={key}>
                    <Link
                      {...changeLocation(key)}
                      className="inline-flex min-h-9 items-center rounded-full border border-border px-3 text-sm text-foreground hover:bg-accent"
                    >
                      {changeLabels[key]}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Verificação" icon={ListChecks} id="verificacao">
            {result.overview.issues.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-foreground">
                <CircleCheck className="size-4 text-cacto" aria-hidden />
                Nada a corrigir.
              </p>
            ) : (
              <SiteIssues issues={result.overview.issues} />
            )}
          </Card>

          <Card title="O que fazer agora" icon={Compass}>
            <NextSteps overview={result.overview} />
          </Card>

          <Card title="Ir para" icon={Navigation}>
            <ul className="grid gap-2 sm:grid-cols-2">
              {SHORTCUTS.filter((item) => can(auth, item.action)).map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm text-foreground hover:bg-accent"
                  >
                    <item.icon className="size-4 text-muted-foreground" aria-hidden />
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}

function NextSteps({ overview }: { overview: SiteOverview }) {
  const { auth } = Route.useRouteContext();
  const canRequests = can(auth, Action.Site.Requests);
  const requests = useQuery({
    queryKey: [QueryKey.SiteRequestsNewCount],
    queryFn: () => listCustomRequests({ data: { status: "new", page: 1, pageSize: 1 } }),
    enabled: canRequests,
  });
  const canSupport = can(auth, Action.Support.View);
  const support = useQuery({
    queryKey: [QueryKey.SupportOpenCount],
    queryFn: () => getSupportOpenCount(),
    enabled: canSupport,
  });
  const openSupport = support.data?.ok ? support.data.openCount : 0;
  const newRequests = requests.data?.ok ? requests.data.total : 0;
  const errors = overview.issues.filter((issue) => issue.level === "error").length;
  const pending = overview.pendingChanges.length;
  const steps: ReactNode[] = [];

  if (errors > 0) {
    steps.push(
      <li key="errors" className="flex items-start gap-2 text-sm text-foreground">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
        <span>
          {errors === 1 ? "1 item impede" : `${errors} itens impedem`} a publicação.{" "}
          <a href="#verificacao" className="text-azul underline-offset-4 hover:underline">
            Ver a verificação
          </a>
        </span>
      </li>,
    );
  }
  if (newRequests > 0) {
    steps.push(
      <li key="requests" className="flex items-start gap-2 text-sm text-foreground">
        <Inbox className="mt-0.5 size-4 shrink-0 text-terracota-escura" aria-hidden />
        <span>
          {newRequests === 1 ? "1 pedido novo" : `${newRequests} pedidos novos`} à espera de
          resposta.{" "}
          <Link
            to="/admin/site/requests"
            search={{ status: "new" }}
            className="text-azul underline-offset-4 hover:underline"
          >
            Abrir pedidos
          </Link>
        </span>
      </li>,
    );
  }
  if (openSupport > 0) {
    steps.push(
      <li key="support" className="flex items-start gap-2 text-sm text-foreground">
        <LifeBuoy className="mt-0.5 size-4 shrink-0 text-terracota-escura" aria-hidden />
        <span>
          {openSupport === 1 ? "1 chamado" : `${openSupport} chamados`} {SupportText.OverviewPrefix}{" "}
          <Link
            to="/admin/site/support"
            search={{ status: "open" }}
            className="text-azul underline-offset-4 hover:underline"
          >
            {SupportText.OverviewOpen}
          </Link>
        </span>
      </li>,
    );
  }
  if (pending > 0 && errors === 0) {
    steps.push(
      <li key="publish" className="space-y-2 text-sm text-foreground">
        <p>{pending === 1 ? "1 área" : `${pending} áreas`} com alterações salvas por publicar.</p>
        <PublishButton label="Rever e publicar" variant="outline" showCount={false} />
      </li>,
    );
  }

  if (canRequests && requests.isLoading) {
    steps.push(<Skeleton key="requests-loading" className="h-5 w-56" />);
  }

  if (steps.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-foreground">
        <CircleCheck className="size-4 text-cacto" aria-hidden />
        Nada pendente: o conteúdo salvo está publicado e não há pedidos à espera.
      </p>
    );
  }
  return <ul className="space-y-3">{steps}</ul>;
}
