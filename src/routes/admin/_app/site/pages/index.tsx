import { createFileRoute, Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck, ExternalLink, FileText, Pencil } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { PublishButton } from "@/components/cms/publish-dialog";
import { Button } from "@/components/ui/button";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { pageLabels, pagePaths } from "@/lib/site/blocks";
import { checkPages } from "@/lib/site/checks";
import { listSitePages } from "@/lib/site/pages.functions";
import { getSiteSettings } from "@/lib/site/site.functions";
import type { SitePageKey } from "@/lib/site/types";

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Páginas"
        description="Os textos das páginas do site, bloco a bloco."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Páginas" }]}
        actions={<PublishButton />}
      />
      {!result.ok ? (
        <EmptyState title="Não foi possível carregar as páginas" description={result.message} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {PAGES.map((key) => {
            const blocks = result.blocks.filter((block) => block.page === key);
            const hidden = blocks.filter((block) => !block.visible).length;
            const active = settings.ok ? settings.settings.languages.value.active : ["pt" as const];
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
                  {blocks.length} blocos{hidden > 0 ? ` · ${hidden} ocultos` : ""}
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
      )}
    </div>
  );
}
