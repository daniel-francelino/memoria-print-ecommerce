import { createFileRoute, Link } from "@tanstack/react-router";
import { CircleCheck, ExternalLink, FilePlus2, FileText, Lock, Pencil } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { WarningTip } from "@/components/shared/admin/warning-tip";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { LoaderError } from "@/components/cms/common/loader-error";
import { CreatePageButton } from "@/components/cms/pages/page-parts";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { SiteStateBadge } from "@/components/cms/publishing/site-state-badge";
import { Button } from "@/components/shared/ui/button";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { pageTree } from "@/lib/shared/content/paths";
import { listSitePages } from "@/lib/cms/pages/pages.functions";
import { getSiteSettings, getStructureIssues } from "@/lib/cms/settings/site.functions";
import type { SiteIssue, SitePage } from "@/lib/shared/content/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { useSiteState } from "@/hooks/cms/publishing/use-site-state";

export const Route = createFileRoute("/admin/_app/(cms)/site/pages/")({
  head: adminHead("Páginas do site"),
  beforeLoad: ({ context }) => requireAction(context, Action.Site.View),
  loader: async () => {
    const [result, settings, issues] = await Promise.all([
      listSitePages(),
      getSiteSettings(),
      getStructureIssues(),
    ]);
    return { result, settings, issues };
  },
  pendingComponent: () => <PageSkeleton rows={4} />,
  component: PagesPage,
});

function PagesPage() {
  const { result, settings, issues } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const active = settings.ok ? settings.settings.languages.value.active : ["pt" as const];
  const problems = issues.ok ? issues.issues : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Páginas"
        description="As páginas do site, em árvore: o endereço de cada uma, o cabeçalho e o rodapé que usa e os blocos de que é feita."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Páginas" }]}
        actions={
          <>
            {result.ok && can(auth, Action.Site.Structure) ? (
              <CreatePageButton pages={result.structure.pages} activeLanguages={active} />
            ) : null}
            <PublishButton />
          </>
        }
      />
      {!result.ok ? (
        <LoaderError title="Não foi possível carregar as páginas" message={result.message} />
      ) : result.structure.pages.length === 0 ? (
        <EmptyState
          icon={FilePlus2}
          title="Ainda não há páginas"
          description="Crie a primeira página e monte-a com blocos."
        />
      ) : (
        <ul className="space-y-2">
          {pageTree(result.structure.pages).map((page) => (
            <PageRow key={page.id} page={page} depth={page.depth} issues={problems} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PageRow({ page, depth, issues }: { page: SitePage; depth: number; issues: SiteIssue[] }) {
  const state = useSiteState("page", page.id, page.marked);
  const mine = issues.filter(
    (issue) =>
      (issue.item?.kind === "page" && issue.item.pageId === page.id) ||
      (issue.item?.kind === "block" && issue.item.pageId === page.id),
  );
  const errors = mine.filter((issue) => issue.level === "error").length;
  const warnings = mine.length - errors;
  return (
    <SectionCard
      padding="sm"
      as="li"
      className="flex flex-wrap items-center gap-3"
      style={{ marginLeft: `${depth * 1.5}rem` }}
    >
      <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1 basis-56 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-display text-lg text-foreground">
            {page.title.pt || page.paths.pt}
          </span>
          <span className="text-sm text-muted-foreground">{page.paths.pt}</span>
          {page.systemKey ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-areia-escura px-2 py-0.5 text-xs text-foreground">
              <Lock className="size-3" aria-hidden />
              Sistema
            </span>
          ) : null}
        </p>
        <p className="text-xs text-muted-foreground">
          {page.blockCount === 1 ? "1 bloco" : `${page.blockCount} blocos`}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <SiteStateBadge state={state} />
          {errors > 0 ? (
            <WarningTip
              tone="error"
              label={errors === 1 ? "1 item por corrigir" : `${errors} itens por corrigir`}
            />
          ) : page.marked ? (
            <span className="inline-flex items-center gap-1 text-foreground">
              <CircleCheck className="size-4 text-cacto" aria-hidden />
              Pronta para publicar
            </span>
          ) : null}
          {warnings > 0 ? (
            <WarningTip label={warnings === 1 ? "1 aviso" : `${warnings} avisos`} />
          ) : null}
        </div>
      </div>
      <Button asChild>
        <Link to="/admin/site/pages/$pageId" params={{ pageId: page.id }} search={{}}>
          <Pencil aria-hidden />
          Editar
        </Link>
      </Button>
      {page.marked ? (
        <Button asChild variant="outline">
          <a href={page.paths.pt} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden />
            Ver publicada
          </a>
        </Button>
      ) : null}
    </SectionCard>
  );
}
