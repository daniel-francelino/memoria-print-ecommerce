import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ListTree, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { TextField } from "@/components/shared/admin/form-fields";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { LoaderError } from "@/components/cms/common/loader-error";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { Button } from "@/components/shared/ui/button";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { createSiteMenu, deleteSiteMenu, listSiteMenus } from "@/lib/cms/menus/menus.functions";
import type { SiteMenu } from "@/lib/shared/content/types";
import { SectionCard } from "@/components/shared/admin/section-card";
import { FormDialog } from "@/components/shared/admin/form-dialog";

export const Route = createFileRoute("/admin/_app/(cms)/site/menus/")({
  head: adminHead("Menus do site"),
  beforeLoad: ({ context }) => requireAction(context, Action.Site.View),
  loader: () => listSiteMenus(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: MenusPage,
});

function MenusPage() {
  const result = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const canEdit = can(auth, Action.Site.Menus);
  const router = useRouter();
  const navigate = useNavigate();
  const { busy, run } = useServerAction();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState<SiteMenu | null>(null);

  async function create() {
    let created = "";
    await run(
      async () => {
        const response = await createSiteMenu({ data: { name } });
        if (response.ok) created = response.id;
        return response;
      },
      {
        success: "Menu criado. Acrescente os links.",
        after: async () => {
          setCreating(false);
          setName("");
          await navigate({ to: "/admin/site/menus/$menuId", params: { menuId: created } });
        },
      },
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menus"
        description="Listas de links que os cabeçalhos e rodapés mostram. Escolhe-se o texto de cada link e para onde leva; o endereço acompanha a página se ela mudar."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Menus" }]}
        actions={
          <>
            {canEdit ? (
              <Button type="button" variant="outline" onClick={() => setCreating(true)}>
                <Plus aria-hidden />
                Novo menu
              </Button>
            ) : null}
            <PublishButton />
          </>
        }
      />

      {!result.ok ? (
        <LoaderError title="Não foi possível carregar os menus" message={result.message} />
      ) : result.menus.length === 0 ? (
        <EmptyState
          icon={ListTree}
          title="Ainda não há menus"
          description="Crie um menu para o cabeçalho ou para as colunas do rodapé."
        />
      ) : (
        <ul className="space-y-3">
          {result.menus.map((menu) => (
            <SectionCard
              padding="sm"
              as="li"
              className="flex flex-wrap items-center gap-3"
              key={menu.id}
            >
              <ListTree className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-display text-lg text-foreground">{menu.name}</p>
                <p className="text-xs text-muted-foreground">
                  {menu.items.length === 1 ? "1 link" : `${menu.items.length} links`} ·{" "}
                  {menu.usedBy === 0
                    ? "não é usado"
                    : menu.usedBy === 1
                      ? "usado em 1 lugar"
                      : `usado em ${menu.usedBy} lugares`}
                </p>
              </div>
              <Button asChild>
                <Link to="/admin/site/menus/$menuId" params={{ menuId: menu.id }}>
                  <Pencil aria-hidden />
                  Editar
                </Link>
              </Button>
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  className="text-destructive"
                  disabled={busy}
                  onClick={() => setRemoving(menu)}
                >
                  <Trash2 aria-hidden />
                  Excluir
                </Button>
              ) : null}
            </SectionCard>
          ))}
        </ul>
      )}

      <FormDialog
        open={creating}
        onOpenChange={(next) => {
          if (!next) setCreating(false);
        }}
        icon={ListTree}
        title="Novo menu"
        description="O nome só serve para a equipa o encontrar («Menu principal», «Institucional»…)."
        size="sm:max-w-md"
        busy={busy}
        submitLabel="Criar menu"
        submitIcon={Plus}
        submitDisabled={busy || !name.trim()}
        cancelIcon={X}
        cancelLabel="Cancelar"
        form={{
          onSubmit: (event) => {
            event.preventDefault();
            void create();
          },
          noValidate: true,
        }}
      >
        <TextField
          id="new-menu-name"
          label="Nome do menu"
          required
          value={name}
          onValueChange={setName}
          maxLength={80}
          disabled={busy}
        />
      </FormDialog>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Excluir o menu «${removing?.name ?? ""}»?`}
        description="Os links do menu são excluídos. Um menu que um cabeçalho ou rodapé ainda usa não pode ser excluído."
        confirmLabel="Excluir"
        destructive
        busy={busy}
        onConfirm={() =>
          removing
            ? run(() => deleteSiteMenu({ data: { menuId: removing.id } }), {
                success: "Menu excluído.",
                after: () => router.invalidate(),
              })
            : false
        }
      />
    </div>
  );
}
