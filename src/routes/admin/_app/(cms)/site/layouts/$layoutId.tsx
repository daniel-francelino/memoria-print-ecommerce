import { useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { z } from "zod";

import { TextField } from "@/components/shared/admin/form-fields";
import { WhyDisabled } from "@/components/shared/admin/why-disabled";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { BlockFields } from "@/components/cms/editor/block-fields";
import { componentIcon } from "@/components/cms/editor/component-icons";
import { LoaderError } from "@/components/cms/common/loader-error";
import { PreviewFrame } from "@/components/cms/publishing/preview-frame";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { useCmsForm } from "@/hooks/cms/settings/use-setting-form";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import {
  blockSchema,
  componentDef,
  normalizeContent,
  type BlockContent,
} from "@/lib/shared/content/blocks";
import {
  getSiteLayout,
  saveSiteLayout,
  setDefaultSiteLayout,
} from "@/lib/cms/layouts/layouts.functions";
import { listSitePages } from "@/lib/cms/pages/pages.functions";
import type { JsonObject, RenderModel } from "@/lib/shared/content/render-model";
import { getRenderModel } from "@/lib/cms/publishing/render.functions";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import type { Language, SiteLayout } from "@/lib/shared/content/types";

export const Route = createFileRoute("/admin/_app/(cms)/site/layouts/$layoutId")({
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
          content: value.content,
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
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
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
          value={form.value.name}
          onValueChange={(name) => form.update({ name })}
          maxLength={80}
          error={form.errors["name"]}
          disabled={!canEdit || form.busy}
        />
        <DefaultLayoutSwitch layout={layout} canEdit={canEdit && !form.busy} />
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

/**
 * «Padrão do site» switch: the header or footer that pages without their own choice use. There is
 * always one per region, so it is turned on here and moves away when another one is chosen.
 */
function DefaultLayoutSwitch({ layout, canEdit }: { layout: SiteLayout; canEdit: boolean }) {
  const router = useRouter();
  const { busy, run } = useServerAction();
  const one = layout.region === "header" ? "cabeçalho" : "rodapé";
  const switchId = "layout-default";

  return (
    <div className="space-y-1">
      <div className="flex min-h-11 items-center gap-2">
        <WhyDisabled
          reason={
            layout.isDefault ? `Para trocar o ${one} padrão, marque outro como padrão.` : null
          }
        >
          <Switch
            id={switchId}
            checked={layout.isDefault}
            disabled={!canEdit || busy || layout.isDefault}
            onCheckedChange={(next) => {
              if (!next) return;
              void run(() => setDefaultSiteLayout({ data: { layoutId: layout.id } }), {
                success: `«${layout.name}» passa a ser o ${one} padrão.`,
                after: () => router.invalidate(),
              });
            }}
          />
        </WhyDisabled>
        <Label htmlFor={switchId} className="text-sm font-medium text-foreground">
          Usar como {one} padrão do site
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">
        As páginas que não escolhem um {one} usam este. Vale a partir da próxima publicação.
      </p>
    </div>
  );
}
