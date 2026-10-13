import { createFileRoute, Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck, ExternalLink, FilePlus2, FileText, Pencil } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { LoaderError } from "@/components/cms/loader-error";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { CreatePageButton } from "@/components/cms/custom-page-parts";
import { PublishButton } from "@/components/cms/publish-dialog";
import { SiteStateBadge, useSiteState } from "@/components/cms/site-state-badge";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { pageLabels, pagePaths } from "@/lib/site/blocks";
import { checkPages } from "@/lib/site/checks";
import { listSitePages } from "@/lib/site/pages.functions";
import { getSiteSettings } from "@/lib/site/site.functions";
import type { SiteBlock, SitePage, SitePageKey } from "@/lib/site/types";

export const Route = createFileRoute("/admin/_app/site/pages/")({
  head: adminHead("Páginas do site"),
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  loader: async () => {
    const [result, settings] = await Promise.all([listSitePages(), getSiteSettings()]);
    return { result, settings };
  },
  pendingComponent: () => <PageSkeleton rows={2} />,
  component: PagesPage,
});

const PAGES: SitePageKey[] = ["home", "catalog"];

const descriptions: Record<SitePageKey, string> = {
  home: "A página inicial: abertura, caminhos, coleções, personalizado, feiras, valores, história e convite final.",
  catalog:
    "Textos do catálogo: cabeçalho, pesquisa e convite ao personalizado. As coleções vêm da vitrine.",
};

function PagesPage() {
  const { result, settings } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const active = settings.ok ? settings.settings.languages.value.active : ["pt" as const];
  const custom = result.ok ? result.pages.filter((page) => page.kind === "custom") : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Páginas"
        description="Os textos das páginas do site, bloco a bloco, e páginas novas feitas de blocos."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Páginas" }]}
        actions={
          <>
            {can(auth, "site.edit") ? <CreatePageButton activeLanguages={active} /> : null}
            <PublishButton />
          </>
        }
      />
      {!result.ok ? (
        <LoaderError title="Não foi possível carregar as páginas" message={result.message} />
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2">
            {PAGES.map((key) => {
              const blocks = result.blocks.filter((block) => block.page === key);
              const hidden = blocks.filter((block) => !block.visible).length;
              const errors = checkPages([], blocks, active).filter(
                (issue) => issue.level === "error",
              ).length;
              return (
                <li
                  key={key}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5"
                >
                  <div className="flex items-center gap-2">
                    <FileText className="size-5 text-muted-foreground" aria-hidden />
                    <h2 className="font-display text-xl text-foreground">{pageLabels[key]}</h2>
                    <span className="text-sm text-muted-foreground">{pagePaths[key]}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">{descriptions[key]}</p>
                  <p className="text-sm text-foreground">
                    {blocks.length === 1 ? "1 bloco" : `${blocks.length} blocos`}
                    {hidden > 0 ? ` · ${hidden} ${hidden === 1 ? "oculto" : "ocultos"}` : ""}
                  </p>
                  <p className="flex items-center gap-2 text-sm">
                    {errors > 0 ? (
                      <>
                        <CircleAlert className="size-4 text-destructive" aria-hidden />
                        <span className="text-destructive">
                          {errors} {errors === 1 ? "bloco incompleto" : "blocos incompletos"}
                        </span>
                      </>
                    ) : (
                      <>
                        <CircleCheck className="size-4 text-cacto" aria-hidden />
                        <span className="text-foreground">Completa em todos os idiomas ativos</span>
                      </>
                    )}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Button asChild>
                      <Link to="/admin/site/pages/$pageKey" params={{ pageKey: key }} search={{}}>
                        <Pencil aria-hidden />
                        Editar
                      </Link>
                    </Button>
                    <Button asChild variant="outline">
                      <a href={pagePaths[key]} target="_blank" rel="noopener noreferrer">
                        <ExternalLink aria-hidden />
                        Ver publicada
                      </a>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 font-display text-2xl text-foreground">
              <FilePlus2 className="size-5 text-muted-foreground" aria-hidden="true" />
              Páginas novas
            </h2>
            {custom.length === 0 ? (
              <EmptyState
                icon={FilePlus2}
                title="Nenhuma página nova ainda"
                description="Crie páginas como «Sobre nós», «Perguntas frequentes» ou «Onde nos encontrar», montadas com blocos de texto, imagens, perguntas e feiras."
              />
            ) : (
              <ul className="grid gap-4 md:grid-cols-2">
                {custom.map((page) => (
                  <CustomPageCard
                    key={page.key}
                    page={page}
                    blocks={result.blocks.filter((block) => block.page === page.key)}
                    active={active}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function CustomPageCard({
  page,
  blocks,
  active,
}: {
  page: SitePage;
  blocks: SiteBlock[];
  active: ("pt" | "en" | "es")[];
}) {
  const errors = checkPages([page], blocks, active).filter((issue) => issue.level === "error");
  const state = useSiteState("page", page.key, page.published);
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <FileText className="size-5 text-muted-foreground" aria-hidden />
        <h3 className="font-display text-xl text-foreground">{page.title?.pt || page.slug}</h3>
        <span className="text-sm text-muted-foreground">/{page.slug}</span>
      </div>
      <p>
        <SiteStateBadge state={state} />
      </p>
      <p className="text-sm text-foreground">
        {blocks.length === 1 ? "1 bloco" : `${blocks.length} blocos`}
      </p>
      {page.published ? (
        <p className="flex items-center gap-2 text-sm">
          {errors.length > 0 ? (
            <>
              <CircleAlert className="size-4 text-destructive" aria-hidden />
              <span className="text-destructive">
                {errors.length === 1
                  ? "1 item por corrigir"
                  : `${errors.length} itens por corrigir`}
              </span>
            </>
          ) : (
            <>
              <CircleCheck className="size-4 text-cacto" aria-hidden />
              <span className="text-foreground">Pronta para publicar</span>
            </>
          )}
        </p>
      ) : null}
      <div className="mt-auto">
        <Button asChild>
          <Link to="/admin/site/pages/$pageKey" params={{ pageKey: page.key }} search={{}}>
            <Pencil aria-hidden />
            Editar
          </Link>
        </Button>
      </div>
    </li>
  );
}
