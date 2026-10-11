import { createFileRoute, Link } from "@tanstack/react-router";
import { CircleCheck, ExternalLink, FileText, Info, Rocket, Search, Settings2 } from "lucide-react";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { PublishButton } from "@/components/cms/publish-dialog";
import { SiteIssues } from "@/components/cms/site-issues";
import { Button } from "@/components/ui/button";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { formatDateTime } from "@/lib/format";
import { changeLocation } from "@/lib/site/locations";
import { getSiteOverview } from "@/lib/site/site.functions";
import { changeLabels } from "@/lib/site/types";

export const Route = createFileRoute("/admin/_app/site/")({
  head: adminHead("Site"),
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  loader: () => getSiteOverview(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: SiteOverviewPage,
});

const SHORTCUTS = [
  { to: "/admin/site/pages", label: "Páginas", icon: FileText },
  { to: "/admin/site/settings", label: "Configurações", icon: Settings2 },
  { to: "/admin/site/seo", label: "SEO", icon: Search },
  { to: "/admin/site/publications", label: "Publicações", icon: Rocket },
] as const;

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-lg text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function SiteOverviewPage() {
  const result = Route.useLoaderData();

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

      <p className="flex items-start gap-2 rounded-2xl border border-azul/30 bg-azul/5 px-4 py-3 text-sm text-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-azul" aria-hidden />
        <span>
          O site público ainda mostra o conteúdo que está no código. A conexão com as versões
          publicadas aqui será feita na etapa de integração com o site.
        </span>
      </p>

      {!result.ok ? (
        <EmptyState
          title="Não foi possível carregar o estado do site"
          description={result.message}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Versão publicada">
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
              <p className="text-sm text-muted-foreground">
                Ainda não há nenhuma versão publicada.
              </p>
            )}
          </Card>

          <Card title="Alterações não publicadas">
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

          <Card title="Verificação">
            {result.overview.issues.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-foreground">
                <CircleCheck className="size-4 text-cacto" aria-hidden />
                Nada a corrigir.
              </p>
            ) : (
              <SiteIssues issues={result.overview.issues} />
            )}
          </Card>

          <Card title="Atalhos">
            <ul className="grid gap-2 sm:grid-cols-2">
              {SHORTCUTS.map((item) => (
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
