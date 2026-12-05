import { createFileRoute, notFound } from "@tanstack/react-router";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { LoaderError } from "@/components/cms/common/loader-error";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { getSiteMenu } from "@/lib/cms/menus/menus.functions";
import { listSitePages } from "@/lib/cms/pages/pages.functions";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import { MenuForm } from "@/components/cms/menus/menu-form";

export const Route = createFileRoute("/admin/_app/(cms)/site/menus/$menuId")({
  head: adminHead("Editar menu do site"),
  beforeLoad: ({ context, params }) => {
    requireAction(context, Action.Site.View);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.menuId)) {
      throw notFound();
    }
  },
  loader: async ({ params }) => {
    const [menu, settings, pages] = await Promise.all([
      getSiteMenu({ data: { menuId: params.menuId } }),
      getSiteSettings(),
      listSitePages(),
    ]);
    return { menu, settings, pages };
  },
  pendingComponent: () => <PageSkeleton rows={4} />,
  component: MenuEditor,
});

function MenuEditor() {
  const { menu, settings, pages } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const canEdit = can(auth, Action.Site.Menus);

  if (!menu.ok || !settings.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Menu"
          breadcrumbs={[
            { label: "Site", to: "/admin/site" },
            { label: "Menus", to: "/admin/site/menus" },
            { label: "Menu" },
          ]}
        />
        <LoaderError
          title="Não foi possível abrir o menu"
          message={!menu.ok ? menu.message : !settings.ok ? settings.message : ""}
        />
      </div>
    );
  }

  const home = pages.ok ? pages.structure.pages.find((page) => page.systemKey === "home") : null;
  return (
    <div className="space-y-6">
      <PageHeader
        title={menu.menu.name}
        description="Os links do menu, pela ordem em que aparecem. Cada link tem texto em cada idioma e um destino."
        breadcrumbs={[
          { label: "Site", to: "/admin/site" },
          { label: "Menus", to: "/admin/site/menus" },
          { label: menu.menu.name },
        ]}
        actions={
          <>
            <EditingLanguageSelect />
            <PublishButton />
          </>
        }
      />
      <MenuForm
        key={menu.menu.version}
        menu={menu.menu}
        active={settings.settings.languages.value.active}
        canEdit={canEdit}
        homeId={home?.id ?? null}
      />
    </div>
  );
}
