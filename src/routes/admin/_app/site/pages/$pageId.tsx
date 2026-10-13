import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  Library,
  LayoutTemplate,
  Link2Off,
  MonitorSmartphone,
  MoreHorizontal,
  Plus,
  Settings2,
  FileSearch,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { TextField } from "@/components/admin/form-fields";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { BlockForm } from "@/components/cms/block-form";
import { BlockPicker } from "@/components/cms/block-picker";
import { componentIcon } from "@/components/cms/component-icons";
import { EmptyState } from "@/components/admin/empty-state";
import { LoaderError } from "@/components/cms/loader-error";
import { LayoutTab, SeoTab, SettingsTab } from "@/components/cms/page-tabs";
import { PreviewFrame } from "@/components/cms/preview-frame";
import { PublishButton } from "@/components/cms/publish-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { componentDef, type Appearance, type BlockContent } from "@/lib/site/blocks";
import type { JsonObject, RenderModel } from "@/lib/site/render-model";
import { moveId } from "@/lib/site/order";
import {
  addSiteBlock,
  duplicateSiteBlock,
  getSitePage,
  type Structure,
  removeSiteBlock,
  reorderSiteBlocks,
  setSiteBlockVisible,
  shareSiteBlock,
  unshareSiteBlock,
} from "@/lib/site/pages.functions";
import { getRenderModel } from "@/lib/site/render.functions";
import { getSiteSettings, getStructureIssues } from "@/lib/site/site.functions";
import type { Language, PlacedBlock } from "@/lib/site/types";
import { cn } from "@/lib/utils";

const TABS = ["content", "layout", "seo", "settings"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/admin/_app/site/pages/$pageId")({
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
            <Button
              type="button"
              variant="outline"
              className="2xl:hidden"
              onClick={() => setPreviewOpen(true)}
            >
              <MonitorSmartphone aria-hidden />
              Pré-visualizar
            </Button>
            {page.marked ? (
              <Button asChild variant="outline">
                <a href={page.paths.pt} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden />
                  Ver página publicada
                </a>
              </Button>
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
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] 2xl:grid-cols-[17rem_minmax(0,1fr)_minmax(0,26rem)]">
            <BlockList
              pageId={page.id}
              pageTitle={page.title.pt}
              blocks={blocks}
              shared={result.structure.shared}
              selectedId={selected?.id ?? null}
              incomplete={incomplete}
              canEdit={canEdit}
              canStructure={canStructure}
              onSelect={(block) => setSearch({ block: block.id })}
              onSelectNew={(id) => setSearch({ block: id })}
            />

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
            <SheetTitle className="font-display text-xl">Pré-visualização</SheetTitle>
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

function BlockRow({
  block,
  index,
  count,
  current,
  incomplete,
  canEdit,
  canStructure,
  busy,
  onSelect,
  onMove,
  onVisible,
  onDuplicate,
  onShare,
  onUnshare,
  onRemove,
}: {
  block: PlacedBlock;
  index: number;
  count: number;
  current: boolean;
  incomplete: boolean;
  canEdit: boolean;
  canStructure: boolean;
  busy: boolean;
  onSelect: () => void;
  onMove: (direction: -1 | 1) => void;
  onVisible: () => void;
  onDuplicate: () => void;
  onShare: () => void;
  onUnshare: () => void;
  onRemove: () => void;
}) {
  const def = componentDef(block.component);
  const Icon = componentIcon(block.component);
  const label = block.name || def?.label || block.component;
  return (
    <li
      className={cn(
        "flex items-center gap-1 rounded-xl border p-1 pl-2",
        current ? "border-primary bg-accent" : "border-border bg-card",
      )}
    >
      <button
        type="button"
        aria-current={current ? "true" : undefined}
        onClick={onSelect}
        className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span
          className={cn(
            "truncate",
            block.visible ? "text-foreground" : "text-muted-foreground line-through",
          )}
        >
          {label}
        </span>
        {!block.visible ? <span className="sr-only">(oculto)</span> : null}
        {block.scope === "shared" ? (
          <Library className="size-3.5 shrink-0 text-azul" aria-label="Partilhado" />
        ) : null}
        {incomplete ? (
          <CircleAlert className="size-4 shrink-0 text-destructive" aria-label="Incompleto" />
        ) : null}
      </button>
      {canEdit ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={block.visible ? `Ocultar ${label}` : `Mostrar ${label}`}
          title={block.visible ? "Ocultar" : "Mostrar"}
          disabled={busy}
          onClick={onVisible}
        >
          {block.visible ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        </Button>
      ) : null}
      {canStructure ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Mais ações: ${label}`}
              disabled={busy}
            >
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={index === 0} onSelect={() => onMove(-1)}>
              <ArrowUp aria-hidden />
              Subir
            </DropdownMenuItem>
            <DropdownMenuItem disabled={index === count - 1} onSelect={() => onMove(1)}>
              <ArrowDown aria-hidden />
              Descer
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onDuplicate}>
              <Copy aria-hidden />
              Duplicar
            </DropdownMenuItem>
            {block.scope === "shared" ? (
              <DropdownMenuItem onSelect={onUnshare}>
                <Link2Off aria-hidden />
                Desvincular (cópia só desta página)
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={onShare}>
                <Library aria-hidden />
                Partilhar com outras páginas
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={onRemove}
            >
              <Trash2 aria-hidden />
              {block.scope === "shared" ? "Tirar desta página" : "Excluir"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </li>
  );
}

/** The blocks of the page: pick one to edit, hide, reorder, duplicate, share, remove, or add. */
function BlockList({
  pageId,
  pageTitle,
  blocks,
  shared,
  selectedId,
  incomplete,
  canEdit,
  canStructure,
  onSelect,
  onSelectNew,
}: {
  pageId: string;
  pageTitle: string;
  blocks: PlacedBlock[];
  shared: Structure["shared"];
  selectedId: string | null;
  incomplete: Set<string>;
  canEdit: boolean;
  canStructure: boolean;
  onSelect: (block: PlacedBlock) => void;
  onSelectNew: (id: string) => void;
}) {
  const router = useRouter();
  const { busy, run } = useServerAction();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<PlacedBlock | null>(null);
  const [sharing, setSharing] = useState<PlacedBlock | null>(null);
  const [shareName, setShareName] = useState("");
  const ids = blocks.map((block) => block.id);
  const refresh = () => router.invalidate();

  const move = (block: PlacedBlock, direction: -1 | 1) =>
    void run(() => reorderSiteBlocks({ data: { pageId, ids: moveId(ids, block.id, direction) } }), {
      success: "Ordem salva.",
      after: refresh,
    });

  return (
    <nav aria-label="Blocos da página" className="min-w-0 space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Layers className="size-4 text-muted-foreground" aria-hidden="true" />
        Blocos
      </h2>
      <ol className="space-y-1.5">
        {blocks.map((block, index) => (
          <BlockRow
            key={block.id}
            block={block}
            index={index}
            count={blocks.length}
            current={block.id === selectedId}
            incomplete={incomplete.has(block.id)}
            canEdit={canEdit}
            canStructure={canStructure}
            busy={busy}
            onSelect={() => onSelect(block)}
            onMove={(direction) => move(block, direction)}
            onVisible={() =>
              void run(
                () =>
                  setSiteBlockVisible({
                    data: { pageId, blockId: block.id, visible: !block.visible },
                  }),
                {
                  success: block.visible
                    ? "O bloco fica oculto ao publicar."
                    : "O bloco volta a aparecer ao publicar.",
                  after: refresh,
                },
              )
            }
            onDuplicate={() => {
              let created = "";
              void run(
                async () => {
                  const result = await duplicateSiteBlock({ data: { pageId, blockId: block.id } });
                  if (result.ok) created = result.id;
                  return result;
                },
                {
                  success: "Bloco duplicado.",
                  after: async () => {
                    await refresh();
                    onSelectNew(created);
                  },
                },
              );
            }}
            onShare={() => {
              setShareName(componentDef(block.component)?.label ?? "");
              setSharing(block);
            }}
            onUnshare={() => {
              let created = "";
              void run(
                async () => {
                  const result = await unshareSiteBlock({ data: { pageId, blockId: block.id } });
                  if (result.ok) created = result.id;
                  return result;
                },
                {
                  success: "Bloco desvinculado: esta página tem agora uma cópia só sua.",
                  after: async () => {
                    await refresh();
                    onSelectNew(created);
                  },
                },
              );
            }}
            onRemove={() => setRemoving(block)}
          />
        ))}
      </ol>
      {canStructure ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => setAdding(true)}
        >
          <Plus aria-hidden />
          Adicionar bloco
        </Button>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Os blocos ocultos mantêm o texto, mas não vão para o site.
      </p>

      <BlockPicker
        open={adding}
        onOpenChange={setAdding}
        shared={shared}
        placedIds={new Set(ids)}
        hasComponent={(type) => blocks.some((block) => block.component === type)}
        busy={busy}
        onPickComponent={(component) => {
          let created = "";
          void run(
            async () => {
              const result = await addSiteBlock({ data: { pageId, component } });
              if (result.ok) created = result.id;
              return result;
            },
            {
              success: "Bloco acrescentado. Preencha-o e salve.",
              after: async () => {
                setAdding(false);
                await refresh();
                onSelectNew(created);
              },
            },
          );
        }}
        onPickShared={(sharedId) => {
          let created = "";
          void run(
            async () => {
              const result = await addSiteBlock({ data: { pageId, sharedId } });
              if (result.ok) created = result.id;
              return result;
            },
            {
              success: "Bloco partilhado acrescentado.",
              after: async () => {
                setAdding(false);
                await refresh();
                onSelectNew(created);
              },
            },
          );
        }}
      />

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={
          removing?.scope === "shared"
            ? `Tirar «${removing.name}» desta página?`
            : `Excluir o bloco «${componentDef(removing?.component ?? "")?.label ?? ""}»?`
        }
        description={
          removing?.scope === "shared"
            ? `O bloco continua na biblioteca e nas outras páginas; sai só de «${pageTitle}».`
            : "O conteúdo do bloco é excluído. Se a página já está no site, o bloco sai na próxima publicação."
        }
        confirmLabel={removing?.scope === "shared" ? "Tirar da página" : "Excluir"}
        destructive
        busy={busy}
        onConfirm={() =>
          removing
            ? run(() => removeSiteBlock({ data: { pageId, blockId: removing.id } }), {
                success: "Bloco retirado.",
                after: refresh,
              })
            : false
        }
      />

      <Dialog open={sharing !== null} onOpenChange={(open) => !open && !busy && setSharing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Library className="size-5 text-muted-foreground" aria-hidden="true" />
              Partilhar este bloco
            </DialogTitle>
            <DialogDescription>
              O bloco passa para a biblioteca e pode ser usado em outras páginas. Editá-lo altera-o
              em todas.
            </DialogDescription>
          </DialogHeader>
          <TextField
            id="share-name"
            label="Nome na biblioteca"
            required
            value={shareName}
            onValueChange={setShareName}
            maxLength={80}
            disabled={busy}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setSharing(null)}
            >
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={busy || !shareName.trim() || !sharing}
              onClick={() =>
                sharing
                  ? void run(
                      () => shareSiteBlock({ data: { blockId: sharing.id, name: shareName } }),
                      {
                        success: "Bloco partilhado.",
                        after: async () => {
                          setSharing(null);
                          await refresh();
                        },
                      },
                    )
                  : undefined
              }
            >
              <Library aria-hidden="true" />
              Partilhar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </nav>
  );
}
