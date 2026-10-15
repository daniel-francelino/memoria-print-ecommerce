import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { Pencil, PanelBottom, PanelTop, Plus, Star, Trash2, X } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { componentIcon } from "@/components/cms/editor/component-icons";
import { LoaderError } from "@/components/cms/common/loader-error";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { componentDef, layoutComponents } from "@/lib/shared/content/blocks";
import {
  createSiteLayout,
  deleteSiteLayout,
  listSiteLayouts,
  setDefaultSiteLayout,
} from "@/lib/cms/layouts/layouts.functions";
import type { SiteLayout } from "@/lib/shared/content/types";
import { SectionCard } from "@/components/shared/admin/section-card";

export const Route = createFileRoute("/admin/_app/(cms)/site/layouts/")({
  head: adminHead("Cabeçalhos e rodapés do site"),
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  loader: () => listSiteLayouts(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: LayoutsPage,
});

const REGIONS = [
  { region: "header" as const, title: "Cabeçalhos", icon: PanelTop, one: "cabeçalho" },
  { region: "footer" as const, title: "Rodapés", icon: PanelBottom, one: "rodapé" },
];

function LayoutsPage() {
  const result = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const canEdit = can(auth, "site.layouts");
  const router = useRouter();
  const navigate = useNavigate();
  const { busy, run } = useServerAction();
  const [creating, setCreating] = useState<"header" | "footer" | null>(null);
  const [name, setName] = useState("");
  const [component, setComponent] = useState("");
  const [removing, setRemoving] = useState<SiteLayout | null>(null);

  const options = creating ? layoutComponents(creating) : [];

  async function create() {
    if (!creating) return;
    let created = "";
    await run(
      async () => {
        const response = await createSiteLayout({
          data: { region: creating, component: component || (options[0]?.type ?? ""), name },
        });
        if (response.ok) created = response.id;
        return response;
      },
      {
        success: "Layout criado. Preencha os campos.",
        after: async () => {
          setCreating(null);
          setName("");
          setComponent("");
          await navigate({ to: "/admin/site/layouts/$layoutId", params: { layoutId: created } });
        },
      },
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cabeçalhos e rodapés"
        description="O que aparece no topo e no fim das páginas. Cada página usa o que escolher, ou o padrão do site."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Cabeçalhos e rodapés" }]}
        actions={<PublishButton />}
      />

      {!result.ok ? (
        <LoaderError title="Não foi possível carregar os layouts" message={result.message} />
      ) : (
        REGIONS.map(({ region, title, icon: Icon, one }) => {
          const list = result.layouts.filter((layout) => layout.region === region);
          return (
            <section key={region} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 heading-section text-foreground">
                  <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
                  {title}
                </h2>
                {canEdit ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setComponent("");
                      setCreating(region);
                    }}
                  >
                    <Plus aria-hidden />
                    Novo {one}
                  </Button>
                ) : null}
              </div>
              {list.length === 0 ? (
                <EmptyState
                  icon={Icon}
                  title={`Ainda não há ${title.toLowerCase()}`}
                  description={`Crie um ${one} e marque-o como padrão.`}
                />
              ) : (
                <ul className="space-y-3">
                  {list.map((layout) => {
                    const LayoutIcon = componentIcon(layout.component);
                    return (
                      <SectionCard
                        padding="sm"
                        as="li"
                        className="flex flex-wrap items-center gap-3"
                        key={layout.id}
                      >
                        <LayoutIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                        <div className="min-w-0 flex-1 basis-56 space-y-1">
                          <p className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-lg text-foreground">
                              {layout.name}
                            </span>
                            {layout.isDefault ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-cacto px-2 py-0.5 text-xs text-primary-foreground">
                                <Star className="size-3" aria-hidden />
                                Padrão do site
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {componentDef(layout.component)?.label ?? layout.component} ·{" "}
                            {layout.usedBy === 0
                              ? "nenhuma página o escolhe (as outras usam o padrão)"
                              : layout.usedBy === 1
                                ? "escolhido por 1 página"
                                : `escolhido por ${layout.usedBy} páginas`}
                          </p>
                        </div>
                        <Button asChild>
                          <Link to="/admin/site/layouts/$layoutId" params={{ layoutId: layout.id }}>
                            <Pencil aria-hidden />
                            Editar
                          </Link>
                        </Button>
                        {canEdit && !layout.isDefault ? (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void run(
                                  () => setDefaultSiteLayout({ data: { layoutId: layout.id } }),
                                  {
                                    success: `«${layout.name}» passa a ser o ${one} padrão.`,
                                    after: () => router.invalidate(),
                                  },
                                )
                              }
                            >
                              <Star aria-hidden />
                              Tornar padrão
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="text-destructive"
                              disabled={busy}
                              onClick={() => setRemoving(layout)}
                            >
                              <Trash2 aria-hidden />
                              Excluir
                            </Button>
                          </>
                        ) : null}
                      </SectionCard>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })
      )}

      <Dialog open={creating !== null} onOpenChange={(open) => !busy && !open && setCreating(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Plus className="size-5 text-muted-foreground" aria-hidden="true" />
              Novo {creating === "header" ? "cabeçalho" : "rodapé"}
            </DialogTitle>
            <DialogDescription>
              Escolha o modelo e dê-lhe um nome. Os campos preenchem-se a seguir.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <SelectField
              id="new-layout-component"
              label="Modelo"
              value={component || (options[0]?.type ?? "")}
              onValueChange={setComponent}
              options={options.map((item) => ({
                value: item.type,
                label: `${item.label}: ${item.description}`,
              }))}
              disabled={busy}
            />
            <TextField
              id="new-layout-name"
              label="Nome"
              required
              value={name}
              onValueChange={setName}
              maxLength={80}
              disabled={busy}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setCreating(null)}
              >
                <X aria-hidden="true" />
                Cancelar
              </Button>
              <Button type="submit" disabled={busy || !name.trim()} loading={busy}>
                <Plus aria-hidden="true" />
                Criar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Excluir «${removing?.name ?? ""}»?`}
        description="Um layout que alguma página escolhe, ou que é o padrão, não pode ser excluído."
        confirmLabel="Excluir"
        destructive
        busy={busy}
        onConfirm={() =>
          removing
            ? run(() => deleteSiteLayout({ data: { layoutId: removing.id } }), {
                success: "Layout excluído.",
                after: () => router.invalidate(),
              })
            : false
        }
      />
    </div>
  );
}
