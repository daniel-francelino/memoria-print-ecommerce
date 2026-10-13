import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Library, Puzzle, Trash2 } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { componentIcon } from "@/components/cms/component-icons";
import { LoaderError } from "@/components/cms/loader-error";
import { PublishButton } from "@/components/cms/publish-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import {
  COMPONENTS,
  COMPONENT_CATEGORIES,
  componentDef,
  type BlockDef,
  type ComponentCategory,
} from "@/lib/site/blocks";
import { deleteSharedBlock, listSitePages } from "@/lib/site/pages.functions";
import type { SiteBlock } from "@/lib/site/types";

export const Route = createFileRoute("/admin/_app/site/library")({
  head: adminHead("Biblioteca de blocos"),
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  loader: () => listSitePages(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: LibraryPage,
});

const LIST = COMPONENTS as readonly BlockDef[];

function LibraryPage() {
  const result = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const canStructure = can(auth, "site.structure");
  const router = useRouter();
  const { busy, run } = useServerAction();
  const [removing, setRemoving] = useState<(SiteBlock & { usedIn: number }) | null>(null);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Biblioteca de blocos"
        description="Tudo o que se pode pôr numa página: os componentes que existem e os blocos partilhados, que se editam uma vez e aparecem em várias páginas."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Biblioteca de blocos" }]}
        actions={<PublishButton />}
      />

      <Tabs defaultValue="shared">
        <TabsList>
          <TabsTrigger value="shared" className="gap-2">
            <Library className="size-4" aria-hidden="true" />
            Partilhados
          </TabsTrigger>
          <TabsTrigger value="components" className="gap-2">
            <Puzzle className="size-4" aria-hidden="true" />
            Componentes
          </TabsTrigger>
        </TabsList>

        <TabsContent value="shared" className="mt-4">
          {!result.ok ? (
            <LoaderError title="Não foi possível carregar a biblioteca" message={result.message} />
          ) : result.structure.shared.length === 0 ? (
            <EmptyState
              icon={Library}
              title="Ainda não há blocos partilhados"
              description="No editor de uma página, abra o menu «⋯» de um bloco e escolha «Partilhar com outras páginas»."
            />
          ) : (
            <ul className="space-y-3">
              {result.structure.shared.map((block) => {
                const Icon = componentIcon(block.component);
                const pages = result.structure.pages.filter((page) =>
                  (result.structure.blocks[page.id] ?? []).some((item) => item.id === block.id),
                );
                return (
                  <li
                    key={block.id}
                    className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4"
                  >
                    <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0 flex-1 basis-56 space-y-1">
                      <p className="font-display text-lg text-foreground">{block.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {componentDef(block.component)?.label ?? block.component} ·{" "}
                        {block.usedIn === 0
                          ? "não está em nenhuma página"
                          : block.usedIn === 1
                            ? "usado em 1 página"
                            : `usado em ${block.usedIn} páginas`}
                      </p>
                      {pages.length > 0 ? (
                        <p className="flex flex-wrap gap-2 text-sm">
                          {pages.map((page) => (
                            <Link
                              key={page.id}
                              to="/admin/site/pages/$pageId"
                              params={{ pageId: page.id }}
                              search={{ block: block.id }}
                              className="text-azul underline-offset-4 hover:underline"
                            >
                              {page.title.pt || page.paths.pt}
                            </Link>
                          ))}
                        </p>
                      ) : null}
                    </div>
                    {canStructure && block.usedIn === 0 ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="text-destructive"
                        disabled={busy}
                        onClick={() => setRemoving(block)}
                      >
                        <Trash2 aria-hidden />
                        Excluir
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="components" className="mt-4 space-y-8">
          {(Object.keys(COMPONENT_CATEGORIES) as ComponentCategory[]).map((category) => {
            const items = LIST.filter((def) => def.category === category);
            if (items.length === 0) return null;
            return (
              <section key={category} className="space-y-3">
                <h2 className="font-display text-2xl text-foreground">
                  {COMPONENT_CATEGORIES[category]}
                </h2>
                <ul className="grid gap-3 md:grid-cols-2">
                  {items.map((def) => {
                    const Icon = componentIcon(def.type);
                    return (
                      <li
                        key={def.type}
                        className="space-y-2 rounded-2xl border border-border bg-card p-4"
                      >
                        <p className="flex items-center gap-2 font-medium text-foreground">
                          <Icon className="size-5 text-muted-foreground" aria-hidden />
                          {def.label}
                        </p>
                        <p className="text-sm text-muted-foreground">{def.description}</p>
                        <p className="text-xs text-muted-foreground">
                          Campos: {def.fields.map((field) => field.label).join(" · ") || "nenhum"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {def.region === "page"
                            ? def.singleton
                              ? "Um por página."
                              : "Pode repetir na página."
                            : def.region === "header"
                              ? "Cabeçalho."
                              : "Rodapé."}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </TabsContent>
      </Tabs>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Excluir «${removing?.name ?? ""}» da biblioteca?`}
        description="O bloco deixa de existir. Só se exclui um bloco partilhado que nenhuma página usa."
        confirmLabel="Excluir"
        destructive
        busy={busy}
        onConfirm={() =>
          removing
            ? run(() => deleteSharedBlock({ data: { blockId: removing.id } }), {
                success: "Bloco excluído da biblioteca.",
                after: () => router.invalidate(),
              })
            : false
        }
      />
    </div>
  );
}
