import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  LayoutList,
  Lock,
  MonitorSmartphone,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { LoaderError } from "@/components/cms/loader-error";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { BlockFields, type BlockPictures } from "@/components/cms/block-fields";
import { AddBlockMenu, PageSettingsCard } from "@/components/cms/custom-page-parts";
import { PreviewFrame } from "@/components/cms/preview-frame";
import { PublishButton } from "@/components/cms/publish-dialog";
import { SettingFormCard } from "@/components/cms/setting-form";
import { Button } from "@/components/ui/button";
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
import { useCmsForm } from "@/hooks/use-setting-form";
import { useServerAction } from "@/hooks/use-server-action";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import {
  blockDef,
  blockImages,
  blockSchema,
  pageLabels,
  pagePaths,
  pageReorderable,
  type BlockContent,
  type BlockDef,
} from "@/lib/site/blocks";
import { checkPages } from "@/lib/site/checks";
import type { PreviewBlock, PreviewExtra, PreviewSettings } from "@/lib/site/common";
import { listSiteFairs, publishedFairsFrom } from "@/lib/site/fairs.functions";
import { moveId } from "@/lib/site/order";
import {
  deleteSiteBlock,
  getSitePage,
  reorderSiteBlocks,
  saveSiteBlock,
  setSiteBlockVisible,
} from "@/lib/site/pages.functions";
import { getSiteImagePictures } from "@/lib/site/media.functions";
import { getSiteSettings } from "@/lib/site/site.functions";
import { isFixedPage, type Language, type SiteBlock, type SitePage } from "@/lib/site/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/_app/site/pages/$pageKey")({
  head: adminHead("Editar página do site"),
  // The block: its type on the fixed pages (one per type), its id on the new pages.
  validateSearch: (search: Record<string, unknown>): { block?: string | undefined } =>
    typeof search["block"] === "string" && search["block"].length <= 64
      ? { block: search["block"] }
      : {},
  beforeLoad: ({ context, params }) => {
    requireAction(context, "site.view");
    if (!isFixedPage(params.pageKey) && !UUID.test(params.pageKey)) {
      throw notFound();
    }
  },
  loader: async ({ params }) => {
    const page = params.pageKey;
    const custom = !isFixedPage(page);
    const [result, settings, fairs] = await Promise.all([
      getSitePage({ data: { page } }),
      getSiteSettings(),
      custom ? listSiteFairs() : Promise.resolve(null),
    ]);
    return { page, result, settings, fairs: fairs?.ok ? publishedFairsFrom(fairs.fairs) : [] };
  },
  pendingComponent: () => <PageSkeleton rows={4} />,
  component: PageEditor,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Name of the page: «Início», «Catálogo», or the title of a new page. */
const nameOf = (key: string, page: SitePage | null) =>
  isFixedPage(key) ? pageLabels[key] : page?.title?.pt || (page?.slug ? `/${page.slug}` : "Página");

function PageEditor() {
  const { page, result, settings, fairs } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const canEdit = can(auth, "site.edit");

  const blocks = useMemo(
    () => (result.ok ? [...result.blocks].sort((a, b) => a.sortOrder - b.sortOrder) : []),
    [result],
  );
  const custom = !isFixedPage(page);
  const selected =
    blocks.find((block) => (custom ? block.id : block.type) === search.block) ?? blocks[0] ?? null;
  const pageRecord = result.ok ? result.page : null;
  const name = nameOf(page, pageRecord);

  // Below the widest screens the preview opens beside the form, on demand.
  const [previewOpen, setPreviewOpen] = useState(false);

  // What the form of the selected block holds right now (saved or not), for the preview.
  const [live, setLive] = useState<{ id: string; content: BlockContent } | null>(null);

  const settingsValues = settings.ok ? settings.settings : null;
  const active: Language[] = settingsValues?.languages.value.active ?? ["pt"];
  const previewSettings = useMemo<PreviewSettings | null>(
    () =>
      settingsValues
        ? {
            navigation: settingsValues.navigation.value,
            footer: settingsValues.footer.value,
            labels: settingsValues.labels.value,
            message_templates: settingsValues.message_templates.value,
          }
        : null,
    [settingsValues],
  );
  const previewBlocks = useMemo<PreviewBlock[]>(
    () =>
      blocks.map((block) => ({
        type: block.type,
        visible: block.visible,
        content: live?.id === block.id ? live.content : block.content,
      })),
    [blocks, live],
  );

  // Thumbnails of the library images the page uses (and of those just picked).
  const [picked, setPicked] = useState<Record<string, string | null>>({});
  const imageIds = useMemo(
    () =>
      [
        ...new Set(
          previewBlocks.flatMap((block) => blockImages(block.type, block.content as BlockContent)),
        ),
      ].sort(),
    [previewBlocks],
  );
  const missingIds = imageIds.filter((id) => !(id in picked));
  const loaded = useQuery({
    queryKey: ["site-image-pictures", missingIds.join(",")],
    queryFn: () => getSiteImagePictures({ data: { ids: missingIds } }),
    enabled: missingIds.length > 0,
  });
  const pictureUrls = {
    ...(loaded.data?.ok
      ? Object.fromEntries(
          Object.entries(loaded.data.pictures).map(([id, picture]) => [id, picture.thumbUrl]),
        )
      : {}),
    ...picked,
  };
  const previewExtra = useMemo<PreviewExtra>(
    () => ({ title: pageRecord?.title ?? null, pictures: pictureUrls, fairs }),
    // The addresses only change when new pictures arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pageRecord, JSON.stringify(pictureUrls), fairs],
  );
  const pictures: BlockPictures = {
    urls: pictureUrls,
    loading: loaded.isFetching,
    remember: (versionId, url) => setPicked((current) => ({ ...current, [versionId]: url })),
  };

  const crumbs = [
    { label: "Site", to: "/admin/site" as const },
    { label: "Páginas", to: "/admin/site/pages" as const },
    { label: name },
  ];

  if (!result.ok || !settings.ok || !previewSettings) {
    return (
      <div className="space-y-6">
        <PageHeader title={name} breadcrumbs={crumbs} />
        <LoaderError
          title="Não foi possível abrir a página"
          message={!result.ok ? result.message : !settings.ok ? settings.message : ""}
        />
      </div>
    );
  }

  const issues = checkPages([], blocks, active);
  const incomplete = new Set(
    issues
      .filter((issue) => issue.level === "error" && issue.item?.kind === "block")
      .map((issue) => (issue.item?.kind === "block" ? issue.item.id : "")),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={name}
        description={
          custom
            ? `Página nova${pageRecord?.slug ? ` em /${pageRecord.slug}` : ""}: os seus blocos, por idioma. ${pageRecord?.published ? "Marcada para o site: vai na próxima publicação." : "Fora do site até ser marcada e publicada."}`
            : "Textos de cada bloco da página, por idioma. A ordem e os blocos ocultos valem a partir da próxima publicação."
        }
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
            {isFixedPage(page) ? (
              <Button asChild variant="outline">
                <a href={pagePaths[page]} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden />
                  Ver página publicada
                </a>
              </Button>
            ) : null}
            <PublishButton />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] 2xl:grid-cols-[16rem_minmax(0,1fr)_minmax(0,26rem)]">
        <BlockList
          page={page}
          blocks={blocks}
          selectedId={selected?.id ?? null}
          incomplete={incomplete}
          canEdit={canEdit}
          onSelect={(block) =>
            void navigate({ search: { block: custom ? block.id : block.type }, replace: true })
          }
        />

        <div className="min-w-0 space-y-6">
          {custom && pageRecord ? (
            <PageSettingsCard
              key={`page-${pageRecord.version}`}
              page={pageRecord}
              activeLanguages={active}
              canEdit={canEdit}
            />
          ) : null}
          {selected ? (
            <BlockForm
              key={`${selected.id}-${selected.version}`}
              block={selected}
              def={blockDef(selected.type) as BlockDef}
              active={active}
              canEdit={canEdit}
              pictures={pictures}
              onDraft={(content) => setLive({ id: selected.id, content })}
            />
          ) : (
            <EmptyState
              icon={LayoutList}
              title="Esta página ainda não tem blocos"
              {...(custom
                ? { description: "Use «Adicionar bloco» para começar: texto, imagens, perguntas…" }
                : {})}
            />
          )}
        </div>

        <div className="hidden 2xl:block">
          <div className="sticky top-20">
            <PreviewFrame
              page={page}
              blocks={previewBlocks}
              settings={previewSettings}
              extra={previewExtra}
              activeLanguages={active}
            />
          </div>
        </div>
      </div>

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
              page={page}
              blocks={previewBlocks}
              settings={previewSettings}
              extra={previewExtra}
              activeLanguages={active}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function BlockList({
  page,
  blocks,
  selectedId,
  incomplete,
  canEdit,
  onSelect,
}: {
  page: string;
  blocks: SiteBlock[];
  selectedId: string | null;
  incomplete: Set<string>;
  canEdit: boolean;
  onSelect: (block: SiteBlock) => void;
}) {
  const router = useRouter();
  const navigate = useNavigate();
  const { busy, run } = useServerAction();
  const [removing, setRemoving] = useState<SiteBlock | null>(null);
  const ids = blocks.map((block) => block.id);
  const custom = !isFixedPage(page);
  const reorderable = (custom || (isFixedPage(page) && pageReorderable[page])) && canEdit;

  function moveBlock(block: SiteBlock, _index: number, direction: -1 | 1) {
    void run(() => reorderSiteBlocks({ data: { page, ids: moveId(ids, block.id, direction) } }), {
      success: "Ordem salva.",
      after: () => router.invalidate(),
    });
  }

  return (
    <nav aria-label="Blocos da página" className="min-w-0 space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <LayoutList className="size-4 text-muted-foreground" aria-hidden="true" />
        Blocos
      </h2>
      <ol className="space-y-1.5">
        {blocks.map((block, index) => {
          const def = blockDef(block.type);
          const label = def?.label ?? block.type;
          const current = block.id === selectedId;
          return (
            <li
              key={block.id}
              className={cn(
                "flex items-center gap-1 rounded-xl border p-1 pl-2",
                current ? "border-primary bg-accent" : "border-border bg-card",
              )}
            >
              <button
                type="button"
                aria-current={current ? "true" : undefined}
                onClick={() => onSelect(block)}
                className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    "truncate",
                    block.visible ? "text-foreground" : "text-muted-foreground line-through",
                  )}
                >
                  {label}
                </span>
                {!block.visible ? <span className="sr-only">(oculto)</span> : null}
                {incomplete.has(block.id) ? (
                  <CircleAlert
                    className="size-4 shrink-0 text-destructive"
                    aria-label="Incompleto"
                  />
                ) : null}
                {def?.locked ? (
                  <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Fixo" />
                ) : null}
              </button>
              {canEdit && !def?.locked ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={block.visible ? `Ocultar ${label}` : `Mostrar ${label}`}
                  title={block.visible ? "Ocultar" : "Mostrar"}
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () =>
                        setSiteBlockVisible({
                          data: { blockId: block.id, visible: !block.visible },
                        }),
                      {
                        success: block.visible
                          ? `«${label}» fica oculto ao publicar.`
                          : `«${label}» volta a aparecer ao publicar.`,
                        after: () => router.invalidate(),
                      },
                    )
                  }
                >
                  {block.visible ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
                </Button>
              ) : null}
              {reorderable || (canEdit && custom) ? (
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
                    {reorderable ? (
                      <>
                        <DropdownMenuItem
                          disabled={index === 0}
                          onSelect={() => moveBlock(block, index, -1)}
                        >
                          <ArrowUp aria-hidden />
                          Subir
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={index === blocks.length - 1}
                          onSelect={() => moveBlock(block, index, 1)}
                        >
                          <ArrowDown aria-hidden />
                          Descer
                        </DropdownMenuItem>
                      </>
                    ) : null}
                    {reorderable && canEdit && custom ? <DropdownMenuSeparator /> : null}
                    {canEdit && custom ? (
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onSelect={() => setRemoving(block)}
                      >
                        <Trash2 aria-hidden />
                        Excluir
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </li>
          );
        })}
      </ol>
      {custom ? <AddBlockMenu page={page} disabled={!canEdit} /> : null}
      <p className="text-xs text-muted-foreground">
        Os blocos ocultos mantêm o texto, mas não vão para o site.
        {isFixedPage(page) && !pageReorderable[page]
          ? " Os blocos desta página têm lugar fixo."
          : ""}
      </p>
      {isFixedPage(page) ? (
        <Link
          to="/admin/site/seo"
          hash={`seo-${page}`}
          className="inline-block text-xs text-azul underline-offset-4 hover:underline"
        >
          SEO desta página
        </Link>
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Excluir o bloco «${blockDef(removing?.type ?? "")?.label ?? ""}»?`}
        description="O conteúdo do bloco é excluído. Se a página já está no site, o bloco sai na próxima publicação."
        confirmLabel="Excluir"
        destructive
        busy={busy}
        onConfirm={() =>
          removing
            ? run(() => deleteSiteBlock({ data: { blockId: removing.id } }), {
                success: "Bloco excluído.",
                after: async () => {
                  await navigate({ to: ".", search: {}, replace: true });
                  await router.invalidate();
                },
              })
            : false
        }
      />
    </nav>
  );
}

function BlockForm({
  block,
  def,
  active,
  canEdit,
  pictures,
  onDraft,
}: {
  block: SiteBlock;
  def: BlockDef;
  active: Language[];
  canEdit: boolean;
  pictures: BlockPictures;
  onDraft: (content: BlockContent) => void;
}) {
  const form = useCmsForm({
    initial: block.content as BlockContent,
    schema: blockSchema(block.type) ?? blockSchema("quote")!,
    save: (content) =>
      saveSiteBlock({
        data: { blockId: block.id, content: content as BlockContent, version: block.version },
      }),
  });

  useEffect(() => {
    onDraft(form.value);
    // Only the value matters; onDraft changes on every render of the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.value]);

  return (
    <SettingFormCard
      form={form}
      icon={FileText}
      title={def.label}
      description={
        def.anchor ? `${def.description} Âncora no site: #${def.anchor} (fixa).` : def.description
      }
      canEdit={canEdit}
      languages={active}
      readOnlyText="Somente leitura: seu perfil não permite editar as páginas do site."
    >
      {!block.visible ? (
        <p className="rounded-xl bg-areia-escura px-3 py-2 text-sm text-muted-foreground">
          Este bloco está oculto: o texto fica salvo, mas não vai para o site.
        </p>
      ) : null}
      <BlockFields
        def={def}
        value={form.value}
        onChange={(next) => form.setValue(next)}
        errors={form.errors}
        activeLanguages={active}
        pictures={pictures}
        disabled={!canEdit || form.busy}
      />
      {def.fields.some(
        (field) => field.kind === "image" || field.kind === "slots" || field.kind === "gallery",
      ) ? (
        <p className="text-xs text-muted-foreground">
          As imagens escolhidas só ficam disponíveis no site ao publicar.
        </p>
      ) : null}
      {def.type === "fairs" ? (
        <p className="text-xs text-muted-foreground">
          As feiras vêm da agenda: marque as edições em «Próximas feiras».
        </p>
      ) : null}
    </SettingFormCard>
  );
}
