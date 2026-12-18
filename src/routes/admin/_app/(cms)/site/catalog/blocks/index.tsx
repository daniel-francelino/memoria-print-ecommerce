import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BlocksScreen, type BlocksTab } from "@/components/cms/catalog/blocks/blocks-screen";
import { PageHeader } from "@/components/shared/admin/page-header";
import { CONTENT_BLOCK_KINDS } from "@/lib/cms/content-blocks/content-blocks";
import { Action } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";

type Search = { tab?: BlocksTab | undefined };

export const Route = createFileRoute("/admin/_app/(cms)/site/catalog/blocks/")({
  head: adminHead("Blocos de conteúdo"),
  validateSearch: (search: Record<string, unknown>): Search => {
    const tab = [...CONTENT_BLOCK_KINDS, "categories"].find((item) => item === search["tab"]);
    return { tab: tab as BlocksTab | undefined };
  },
  beforeLoad: ({ context }) => requireAction(context, Action.Site.Catalog),
  component: BlocksPage,
});

function BlocksPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  return (
    <div className="space-y-6">
      <PageHeader
        title="Blocos de conteúdo"
        description="Textos reutilizáveis da página do produto, escritos uma vez e associados às categorias."
        breadcrumbs={[
          { label: "Site", to: "/admin/site" },
          { label: "Vitrine do catálogo", to: "/admin/site/catalog" },
          { label: "Blocos de conteúdo" },
        ]}
      />
      <BlocksScreen
        tab={search.tab ?? "details"}
        onTabChange={(tab) => void navigate({ search: { tab }, replace: true })}
      />
    </div>
  );
}
