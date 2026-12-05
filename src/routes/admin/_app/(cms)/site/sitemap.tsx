import { createFileRoute } from "@tanstack/react-router";
import { Copy, FileCode2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { LoaderError } from "@/components/cms/common/loader-error";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { Button } from "@/components/shared/ui/button";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { getSeoFilesPreview } from "@/lib/cms/redirects/redirects.functions";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Action } from "@/lib/shared/auth/actions";

export const Route = createFileRoute("/admin/_app/(cms)/site/sitemap")({
  head: adminHead("Sitemap e robots"),
  beforeLoad: ({ context }) => requireAction(context, Action.Site.View),
  loader: () => getSeoFilesPreview(),
  pendingComponent: () => <PageSkeleton rows={2} />,
  component: SitemapPage,
});

function FileCard({ name, content }: { name: string; content: string }) {
  return (
    <SectionCard className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <FileCode2 className="size-5 text-muted-foreground" aria-hidden="true" />
          {name}
        </h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            void navigator.clipboard
              .writeText(content)
              .then(() => toast.success(`${name} copiado.`))
              .catch(() => toast.error("Não foi possível copiar."))
          }
        >
          <Copy aria-hidden />
          Copiar
        </Button>
      </div>
      <pre className="max-h-96 overflow-auto rounded-xl bg-areia-clara p-4 text-xs leading-relaxed text-foreground">
        {content}
      </pre>
    </SectionCard>
  );
}

function SitemapPage() {
  const result = Route.useLoaderData();
  return (
    <div className="space-y-6">
      <PageHeader
        title="Sitemap e robots"
        description="Gerados a partir da versão publicada: só o que está publicado entra no sitemap."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Sitemap e robots" }]}
        actions={<PublishButton />}
      />
      {!result.ok ? (
        <LoaderError title="Não foi possível gerar os arquivos" message={result.message} />
      ) : !result.files ? (
        <EmptyState
          icon={FileCode2}
          title="Ainda não há versão publicada"
          description="Os arquivos são gerados a partir da versão publicada do site."
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Versão nº {result.files.number}.</p>
          <FileCard name="sitemap.xml" content={result.files.sitemap} />
          <FileCard name="robots.txt" content={result.files.robots} />
        </>
      )}
    </div>
  );
}
