import { useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useMemo } from "react";
import { z } from "zod";

import { TextField } from "@/components/admin/form-fields";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { BlockFields } from "@/components/cms/block-fields";
import { componentIcon } from "@/components/cms/component-icons";
import { LoaderError } from "@/components/cms/loader-error";
import { PreviewFrame } from "@/components/cms/preview-frame";
import { EditingLanguageSelect } from "@/components/cms/editing-language-select";
import { PublishButton } from "@/components/cms/publish-dialog";
import { SettingFormCard } from "@/components/cms/setting-form";
import { useCmsForm } from "@/hooks/use-setting-form";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { blockSchema, componentDef, normalizeContent, type BlockContent } from "@/lib/site/blocks";
import { getSiteLayout, saveSiteLayout } from "@/lib/site/layouts.functions";
import { listSitePages } from "@/lib/site/pages.functions";
import type { JsonObject, RenderModel } from "@/lib/site/render-model";
import { getRenderModel } from "@/lib/site/render.functions";
import { getSiteSettings } from "@/lib/site/site.functions";
import type { Language, SiteLayout } from "@/lib/site/types";

export const Route = createFileRoute("/admin/_app/site/layouts/$layoutId")({
  head: adminHead("Editar cabeçalho ou rodapé"),
  beforeLoad: ({ context, params }) => {
    requireAction(context, "site.view");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.layoutId)) {
      throw notFound();
    }
  },
  loader: async ({ params }) => {
    const [layout, settings, pages] = await Promise.all([
      getSiteLayout({ data: { layoutId: params.layoutId } }),
      getSiteSettings(),
      listSitePages(),
    ]);
    return { layout, settings, pages };
  },
  pendingComponent: () => <PageSkeleton rows={4} />,
  component: LayoutEditor,
});

function LayoutEditor() {
  const { layout, settings, pages } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();

  if (!layout.ok || !settings.ok) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Layout"
          breadcrumbs={[
            { label: "Site", to: "/admin/site" },
            { label: "Cabeçalhos e rodapés", to: "/admin/site/layouts" },
            { label: "Layout" },
          ]}
        />
        <LoaderError
          title="Não foi possível abrir o layout"
          message={!layout.ok ? layout.message : !settings.ok ? settings.message : ""}
        />
      </div>
    );
  }
  const home = pages.ok ? pages.structure.pages.find((page) => page.systemKey === "home") : null;
  return (
    <div className="space-y-6">
      <PageHeader
        title={layout.layout.name}
        description={componentDef(layout.layout.component)?.description}
        breadcrumbs={[
          { label: "Site", to: "/admin/site" },
          { label: "Cabeçalhos e rodapés", to: "/admin/site/layouts" },
          { label: layout.layout.name },
        ]}
        actions={
          <>
            <EditingLanguageSelect />
            <PublishButton />
          </>
        }
      />
      <LayoutForm
        key={layout.layout.version}
        layout={layout.layout}
        active={settings.settings.languages.value.active}
        canEdit={can(auth, "site.layouts")}
        homeId={home?.id ?? null}
      />
    </div>
  );
}

type Value = { name: string; content: BlockContent };

function LayoutForm({
  layout,
  active,
  canEdit,
  homeId,
}: {
  layout: SiteLayout;
  active: Language[];
  canEdit: boolean;
  homeId: string | null;
}) {
  const def = componentDef(layout.component);
  const schema = z.object({
    name: z.string().trim().min(1, "Dê um nome ao layout.").max(80, "Use no máximo 80 caracteres."),
    content: blockSchema(layout.component) ?? z.record(z.unknown()),
  });
  const form = useCmsForm<Value, z.infer<typeof schema>>({
    initial: { name: layout.name, content: normalizeContent(layout.component, layout.content) },
    schema: schema as never,
    save: (value) =>
      saveSiteLayout({
        data: {
          layoutId: layout.id,
          name: value.name,
          content: value.content as BlockContent,
          version: layout.version,
        },
      }),
  });

  // The preview: the home page wearing this layout, with what is on the screen.
  const model = useQuery({
    queryKey: ["site-render-model", homeId ?? "", layout.version],
    queryFn: () => getRenderModel({ data: { pageId: homeId ?? "" } }),
    enabled: Boolean(homeId),
  });
  const previewModel = useMemo<RenderModel | null>(() => {
    if (!model.data?.ok) return null;
    const base = model.data.model;
    return {
      ...base,
      site: {
        ...base.site,
        layouts: {
          ...base.site.layouts,
          [layout.id]: {
            id: layout.id,
            region: layout.region,
            component: layout.component,
            content: form.value.content as JsonObject,
          },
        },
      },
      page: {
        ...base.page,
        headerId: layout.region === "header" ? layout.id : base.page.headerId,
        footerId: layout.region === "footer" ? layout.id : base.page.footerId,
      },
    };
  }, [model.data, form.value.content, layout]);

  if (!def) {
    return (
      <LoaderError
        title="Este layout usa um modelo que já não existe"
        message={`O modelo «${layout.component}» foi retirado. Crie outro layout e escolha-o nas páginas.`}
      />
    );
  }
  const Icon = componentIcon(layout.component);
  const errors = Object.fromEntries(
    Object.entries(form.errors)
      .filter(([path]) => path.startsWith("content."))
      .map(([path, message]) => [path.slice("content.".length), message]),
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <SettingFormCard
        form={form}
        icon={Icon}
        title={def.label}
        {...(layout.isDefault
          ? { description: "É o padrão do site: as páginas que não escolhem usam-no." }
          : {})}
        canEdit={canEdit}
        languages={active}
        readOnlyText="Somente leitura: seu perfil não permite editar os cabeçalhos e rodapés."
      >
        <TextField
          id="layout-name"
          label="Nome do layout"
          required
          hint="Só a equipa vê este nome."
          value={form.value.name}
          onValueChange={(name) => form.update({ name })}
          maxLength={80}
          error={form.errors["name"]}
          disabled={!canEdit || form.busy}
        />
        <BlockFields
          def={def}
          value={form.value.content}
          onChange={(content) => form.update({ content })}
          errors={errors}
          activeLanguages={active}
          pictures={{ urls: {}, remember: () => undefined }}
          disabled={!canEdit || form.busy}
        />
      </SettingFormCard>

      {homeId ? (
        <div className="xl:sticky xl:top-20 xl:h-fit">
          <PreviewFrame
            pageId={homeId}
            model={previewModel}
            activeLanguages={active}
            note="A página inicial com este layout, como está no ecrã, mesmo sem salvar."
          />
        </div>
      ) : null}
    </div>
  );
}
