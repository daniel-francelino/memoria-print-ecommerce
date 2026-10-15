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
  GripVertical,
  Layers,
  Library,
  LayoutTemplate,
  Link2Off,
  MonitorSmartphone,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings2,
  FileSearch,
  Trash2,
  X,
} from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { TextField } from "@/components/shared/admin/form-fields";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { IconButton } from "@/components/shared/admin/icon-button";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { BlockForm } from "@/components/cms/editor/block-form";
import { BlockPicker } from "@/components/cms/editor/block-picker";
import { componentIcon } from "@/components/cms/editor/component-icons";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { LoaderError } from "@/components/cms/common/loader-error";
import { LayoutTab, SeoTab, SettingsTab } from "@/components/cms/pages/page-tabs";
import { PreviewFrame } from "@/components/cms/publishing/preview-frame";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/shared/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { componentDef, type Appearance, type BlockContent } from "@/lib/shared/content/blocks";
import type { JsonObject, RenderModel } from "@/lib/shared/content/render-model";
import { moveId } from "@/lib/cms/common/order";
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
} from "@/lib/cms/pages/pages.functions";
import { getRenderModel } from "@/lib/cms/publishing/render.functions";
import { getSiteSettings, getStructureIssues } from "@/lib/cms/settings/site.functions";
import type { Language, PlacedBlock } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";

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

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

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

/** Whether the screen is wide enough for the block list to float over the content (lg). */
function useIsLarge() {
  const [large, setLarge] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const sync = () => setLarge(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return large;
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
              canEdit={canEdit}
              canStructure={canStructure}
              open={listOpen}
              onOpenChange={setListOpen}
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
  const sortable = useSortable({ id: block.id, disabled: !canStructure || busy });
  return (
    <li
      ref={sortable.setNodeRef}
      style={{
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      }}
      className={cn(
        "flex items-center gap-1 rounded-xl border p-1 pl-1",
        current ? "border-primary bg-accent" : "border-border bg-card",
        sortable.isDragging && "relative z-10 shadow-lg",
      )}
    >
      {canStructure ? (
        <button
          type="button"
          ref={sortable.setActivatorNodeRef}
          aria-label={`Arrastar para mudar a posição: ${label}`}
          title="Arrastar para mudar a posição"
          className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          {...sortable.attributes}
          {...sortable.listeners}
        >
          <GripVertical className="size-4" aria-hidden />
        </button>
      ) : null}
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

/** A block as an icon in the thin strip: select it; hidden ones are dimmed, incomplete ones marked. */
function CompactBlock({
  block,
  current,
  incomplete,
  onSelect,
}: {
  block: PlacedBlock;
  current: boolean;
  incomplete: boolean;
  onSelect: () => void;
}) {
  const Icon = componentIcon(block.component);
  const label = block.name || componentDef(block.component)?.label || block.component;
  return (
    <li>
      <button
        type="button"
        aria-current={current ? "true" : undefined}
        aria-label={`${label}${block.visible ? "" : " (oculto)"}${incomplete ? " (incompleto)" : ""}`}
        title={label}
        onClick={onSelect}
        className={cn(
          "relative flex size-10 items-center justify-center rounded-xl border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          current ? "border-primary bg-accent" : "border-transparent hover:bg-accent",
          !block.visible && "opacity-50",
        )}
      >
        <Icon className="size-5 text-muted-foreground" aria-hidden />
        {incomplete ? (
          <span className="absolute right-1 top-1 size-2 rounded-full bg-destructive" aria-hidden />
        ) : null}
      </button>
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
  open,
  onOpenChange,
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
  /** Wide screens: the list floats over the content; closed it is a thin strip of icons. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (block: PlacedBlock) => void;
  onSelectNew: (id: string) => void;
}) {
  const router = useRouter();
  const large = useIsLarge();
  const compact = large && !open;
  const floating = large && open;
  const nav = useRef<HTMLElement>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  // The order shown while a drag is being saved.
  const [order, setOrder] = useState<string[] | null>(null);
  const { busy, run } = useServerAction();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<PlacedBlock | null>(null);
  const [sharing, setSharing] = useState<PlacedBlock | null>(null);
  const [shareName, setShareName] = useState("");
  const shown = order
    ? order.flatMap((id) => blocks.find((block) => block.id === id) ?? [])
    : blocks;
  const ids = shown.map((block) => block.id);
  const refresh = () => router.invalidate();

  // Floating over the content: a click outside or Escape puts it away.
  useEffect(() => {
    if (!floating) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (nav.current?.contains(target)) return;
      if (target.closest('[role="dialog"], [role="menu"], [data-radix-popper-content-wrapper]')) {
        return;
      }
      onOpenChange(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector('[role="dialog"], [role="menu"]')) {
        onOpenChange(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [floating, onOpenChange]);

  const choose = (block: PlacedBlock) => {
    onSelect(block);
    if (large) onOpenChange(false);
  };

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    setOrder(next);
    void run(() => reorderSiteBlocks({ data: { pageId, ids: next } }), {
      success: "Ordem salva.",
      after: async () => {
        await refresh();
        setOrder(null);
      },
    }).then((saved) => {
      if (!saved) setOrder(null);
    });
  }

  const move = (block: PlacedBlock, direction: -1 | 1) =>
    void run(() => reorderSiteBlocks({ data: { pageId, ids: moveId(ids, block.id, direction) } }), {
      success: "Ordem salva.",
      after: refresh,
    });

  return (
    <nav
      ref={nav}
      aria-label="Blocos da página"
      className={cn(
        "min-w-0",
        large && "absolute inset-y-0 left-0 z-20",
        large && (open ? "w-72" : "w-[3.25rem]"),
      )}
    >
      <div
        className={cn(
          "space-y-2",
          large && "sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto",
          floating && "rounded-2xl border border-border bg-card p-3 shadow-xl",
          compact && "rounded-2xl border border-border bg-card p-1.5",
        )}
      >
        <div className={cn("flex items-center justify-between gap-2", compact && "justify-center")}>
          {!compact ? (
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Layers className="size-4 text-muted-foreground" aria-hidden="true" />
              Blocos
              <InfoTip label="Sobre os blocos">
                Os blocos ocultos mantêm o texto, mas não vão para o site.
                {canStructure ? " Arraste pela alça para mudar a posição." : ""}
              </InfoTip>
            </h2>
          ) : null}
          {large ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-expanded={open}
              aria-label={open ? "Recolher a lista de blocos" : "Expandir a lista de blocos"}
              title={open ? "Recolher" : "Expandir a lista de blocos"}
              onClick={() => onOpenChange(!open)}
            >
              {open ? <PanelLeftClose aria-hidden /> : <PanelLeftOpen aria-hidden />}
            </Button>
          ) : null}
        </div>
        {compact ? (
          <ol className="flex flex-col items-center gap-1">
            {shown.map((block) => (
              <CompactBlock
                key={block.id}
                block={block}
                current={block.id === selectedId}
                incomplete={incomplete.has(block.id)}
                onSelect={() => choose(block)}
              />
            ))}
          </ol>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[verticalOnly]}
            onDragEnd={onDragEnd}
          >
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <ol className="space-y-1.5">
                {shown.map((block, index) => (
                  <BlockRow
                    key={block.id}
                    block={block}
                    index={index}
                    count={shown.length}
                    current={block.id === selectedId}
                    incomplete={incomplete.has(block.id)}
                    canEdit={canEdit}
                    canStructure={canStructure}
                    busy={busy}
                    onSelect={() => choose(block)}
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
                          const result = await duplicateSiteBlock({
                            data: { pageId, blockId: block.id },
                          });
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
                          const result = await unshareSiteBlock({
                            data: { pageId, blockId: block.id },
                          });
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
            </SortableContext>
          </DndContext>
        )}
        {canStructure ? (
          compact ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="mx-auto flex"
              aria-label="Adicionar bloco"
              title="Adicionar bloco"
              onClick={() => setAdding(true)}
            >
              <Plus aria-hidden />
            </Button>
          ) : (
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
          )
        ) : null}
      </div>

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
