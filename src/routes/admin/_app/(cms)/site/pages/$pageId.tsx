import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import {
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  LayoutTemplate,
  MonitorSmartphone,
  Settings2,
  FileSearch,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { IconButton } from "@/components/shared/admin/icon-button";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { BlockForm } from "@/components/cms/editor/block-form";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { LoaderError } from "@/components/cms/common/loader-error";
import { LayoutTab, SeoTab, SettingsTab } from "@/components/cms/pages/page-tabs";
import { PreviewFrame } from "@/components/cms/publishing/preview-frame";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/shared/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { type Appearance, type BlockContent } from "@/lib/shared/content/blocks";
import type { JsonObject, RenderModel } from "@/lib/shared/content/render-model";
import { getSitePage } from "@/lib/cms/pages/pages.functions";
import { getRenderModel } from "@/lib/cms/publishing/render.functions";
import { getSiteSettings, getStructureIssues } from "@/lib/cms/settings/site.functions";
import type { Language } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import { BlockList } from "@/components/cms/pages/block-list";

const TABS = ["content", "layout", "seo", "settings"] as const;

type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/admin/_app/(cms)/site/pages/$pageId")({
  head: adminHead("Editar página do site"),
  validateSearch: (
    search: Record<string, unknown>,
  ): { block?: string | undefined; tab?: Tab | undefined } => ({
    ...(typeof search["block"] === "string" && search["block"].length <= 64
      ? { block: search["block"] }
      : {}),
    ...(TABS.find((tab) => tab === search["tab"]) ? { tab: search["tab"] as Tab } : {}),
  }),
  beforeLoad: ({ context, params }) => {
    requireAction(context, "site.view");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.pageId)) {
      throw notFound();
    }
  },
  loader: async ({ params }) => {
    const [result, settings, issues] = await Promise.all([
      getSitePage({ data: { pageId: params.pageId } }),
      getSiteSettings(),
      getStructureIssues(),
    ]);
    return { result, settings, issues };
  },
  pendingComponent: () => <PageSkeleton rows={4} />,
  component: PageEditor,
});

const PREVIEW_KEY = "memoria-print-site-preview";

/** A yes/no kept in this browser (the preview on or off), safe when storage is unavailable. */
function useStoredFlag(key: string, initial: boolean): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored !== null) setValue(stored === "1");
    } catch {
      // storage unavailable: the choice lasts for this visit only
    }
  }, [key]);
  const update = useCallback(
    (next: boolean) => {
      setValue(next);
      try {
        window.localStorage.setItem(key, next ? "1" : "0");
      } catch {
        // storage unavailable
      }
    },
    [key],
  );
  return [value, update];
}

type Draft = { content: BlockContent; appearance: Appearance; anchor: string | null };

function PageEditor() {
  const { result, settings, issues } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const canEdit = can(auth, "site.edit");
  const canStructure = can(auth, "site.structure");
  const tab: Tab = search.tab ?? "content";

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewOn, setPreviewOn] = useStoredFlag(PREVIEW_KEY, false);
  const [listOpen, setListOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [picked, setPicked] = useState<Record<string, string | null>>({});

  const blocks = result.ok ? result.blocks : [];
  const page = result.ok ? result.page : null;
  const selected = blocks.find((block) => block.id === search.block) ?? blocks[0] ?? null;
  const active: Language[] = settings.ok ? settings.settings.languages.value.active : ["pt"];

  // The page as the preview draws it; it is fetched again whenever something is saved.
  const signature = `${page?.version ?? 0}:${blocks.map((block) => `${block.id}.${block.version}.${block.visible}.${block.sortOrder}`).join(",")}`;
  const model = useQuery({
    queryKey: ["site-render-model", page?.id ?? "", signature],
    queryFn: () => getRenderModel({ data: { pageId: page?.id ?? "" } }),
    enabled: Boolean(page),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
  const base = model.data?.ok ? model.data.model : null;

  const previewModel = useMemo<RenderModel | null>(() => {
    if (!base) return null;
    return {
      ...base,
      site: { ...base.site, pictures: { ...base.site.pictures, ...picked } },
      page: {
        ...base.page,
        blocks: base.page.blocks.map((block) => {
          const draft = drafts[block.id];
          return draft
            ? {
                ...block,
                content: draft.content as JsonObject,
                appearance: draft.appearance as JsonObject,
                anchor: draft.anchor,
              }
            : block;
        }),
      },
    };
  }, [base, drafts, picked]);

  const pictures = {
    urls: { ...(base?.site.pictures ?? {}), ...picked },
    loading: model.isFetching,
    remember: (versionId: string, url: string | null) =>
      setPicked((current) => ({ ...current, [versionId]: url })),
  };

  const crumbs = [
    { label: "Site", to: "/admin/site" as const },
    { label: "Páginas", to: "/admin/site/pages" as const },
    { label: page?.title.pt || "Página" },
  ];

  if (!result.ok || !page) {
    return (
      <div className="space-y-6">
        <PageHeader title="Página" breadcrumbs={crumbs} />
        <LoaderError
          title="Não foi possível abrir a página"
          message={!result.ok ? result.message : ""}
        />
      </div>
    );
  }

  const problems = issues.ok ? issues.issues : [];
  const incomplete = new Set(
    problems
      .filter((issue) => issue.level === "error" && issue.item?.kind === "block")
      .map((issue) => (issue.item?.kind === "block" ? issue.item.blockId : "")),
  );

  const setSearch = (patch: { block?: string | undefined; tab?: Tab | undefined }) =>
    void navigate({ search: (current) => ({ ...current, ...patch }), replace: true });

  return (
    <div className="space-y-6">
      <PageHeader
        title={page.title.pt || page.paths.pt}
        description={`Endereço ${page.paths.pt}. Os blocos, o cabeçalho, o rodapé e o SEO desta página.`}
        breadcrumbs={crumbs}
        actions={
          <>
            <EditingLanguageSelect />
            <span className="2xl:hidden">
              <IconButton
                label="Pré-visualizar"
                icon={MonitorSmartphone}
                variant="outline"
                onClick={() => setPreviewOpen(true)}
              />
            </span>
            <span className="hidden 2xl:inline-flex">
              <IconButton
                label={previewOn ? "Ocultar pré-visualização" : "Mostrar pré-visualização"}
                icon={previewOn ? EyeOff : Eye}
                variant="outline"
                onClick={() => setPreviewOn(!previewOn)}
              />
            </span>
            {page.marked ? (
              <IconButton
                label="Ver página publicada"
                icon={ExternalLink}
                variant="outline"
                onClick={() => window.open(page.paths.pt, "_blank", "noopener,noreferrer")}
              />
            ) : null}
            <PublishButton />
          </>
        }
      />

      <Tabs value={tab} onValueChange={(value) => setSearch({ tab: value as Tab })}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="content" className="gap-2">
            <Layers className="size-4" aria-hidden="true" />
            Conteúdo
          </TabsTrigger>
          <TabsTrigger value="layout" className="gap-2">
            <LayoutTemplate className="size-4" aria-hidden="true" />
            Cabeçalho e rodapé
          </TabsTrigger>
          <TabsTrigger value="seo" className="gap-2">
            <FileSearch className="size-4" aria-hidden="true" />
            SEO
          </TabsTrigger>
          <TabsTrigger value="settings" className="gap-2">
            <Settings2 className="size-4" aria-hidden="true" />
            Definições
          </TabsTrigger>
        </TabsList>

        <TabsContent value="content" className="mt-4">
          <div className="relative space-y-6 lg:space-y-0 lg:pl-[3.75rem]">
            <BlockList
              pageId={page.id}
              pageTitle={page.title.pt}
              blocks={blocks}
              shared={result.structure.shared}
              selectedId={selected?.id ?? null}
              incomplete={incomplete}
              can={{ edit: canEdit, structure: canStructure }}
              panel={{ open: listOpen, onOpenChange: setListOpen }}
              onSelect={(block) => setSearch({ block: block.id })}
              onSelectNew={(id) => setSearch({ block: id })}
            />

            <div
              className={cn(
                "grid grid-cols-1 gap-6",
                previewOn && "2xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]",
              )}
            >
              <div className="min-w-0 space-y-6">
                {selected ? (
                  <BlockForm
                    key={`${selected.id}-${selected.version}`}
                    block={selected}
                    active={active}
                    canEdit={canEdit}
                    pictures={pictures}
                    onDraft={(draft) =>
                      setDrafts((current) => ({ ...current, [selected.id]: draft }))
                    }
                  />
                ) : (
                  <EmptyState
                    icon={Layers}
                    title="Esta página ainda não tem blocos"
                    description={
                      canStructure
                        ? "Use «Adicionar bloco» para começar: texto, imagens, perguntas, cartões…"
                        : "Quem tem acesso à estrutura do site pode acrescentar blocos."
                    }
                  />
                )}
              </div>

              {previewOn ? (
                <div className="hidden 2xl:block">
                  <div className="sticky top-20">
                    <PreviewFrame
                      pageId={page.id}
                      model={previewModel}
                      activeLanguages={active}
                      focusBlockId={selected?.id}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="layout" className="mt-4">
          <LayoutTab
            key={`layout-${page.version}`}
            page={page}
            layouts={result.structure.layouts}
            canEdit={canStructure}
          />
        </TabsContent>

        <TabsContent value="seo" className="mt-4">
          {settings.ok ? (
            <SeoTab
              key={`seo-${page.version}`}
              page={page}
              active={active}
              siteUrl={settings.settings.contacts.value.siteUrl}
              defaults={settings.settings.seo_defaults.value}
              canEdit={canEdit}
            />
          ) : (
            <LoaderError
              title="Não foi possível carregar as configurações"
              message={settings.message}
            />
          )}
        </TabsContent>

        <TabsContent value="settings" className="mt-4">
          <SettingsTab
            key={`settings-${page.version}`}
            page={page}
            pages={result.structure.pages}
            active={active}
            canEdit={canEdit}
            canStructure={canStructure}
          />
        </TabsContent>
      </Tabs>

      <Sheet open={previewOpen} onOpenChange={setPreviewOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl 2xl:hidden">
          <SheetHeader>
            <SheetTitle className="heading-card">Pré-visualização</SheetTitle>
            <SheetDescription>
              Acompanha o que está escrito, mesmo sem salvar. Feche para continuar a editar.
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4">
            <PreviewFrame
              pageId={page.id}
              model={previewModel}
              activeLanguages={active}
              focusBlockId={selected?.id}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
