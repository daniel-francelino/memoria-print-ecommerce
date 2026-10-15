import { useRouter } from "@tanstack/react-router";
import { Layers, Library, PanelLeftClose, PanelLeftOpen, Plus, X } from "lucide-react";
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
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { TextField } from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { BlockPicker } from "@/components/cms/editor/block-picker";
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
import { componentDef } from "@/lib/shared/content/blocks";
import { moveId } from "@/lib/cms/common/order";
import {
  addSiteBlock,
  duplicateSiteBlock,
  type Structure,
  removeSiteBlock,
  reorderSiteBlocks,
  setSiteBlockVisible,
  shareSiteBlock,
  unshareSiteBlock,
} from "@/lib/cms/pages/pages.functions";
import type { PlacedBlock } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import { BlockRow } from "@/components/cms/pages/block-row";
import { CompactBlock } from "@/components/cms/pages/compact-block";

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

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

/** The blocks of the page: pick one to edit, hide, reorder, duplicate, share, remove, or add. */
export function BlockList({
  pageId,
  pageTitle,
  blocks,
  shared,
  selectedId,
  incomplete,
  can,
  panel,
  onSelect,
  onSelectNew,
}: {
  pageId: string;
  pageTitle: string;
  blocks: PlacedBlock[];
  shared: Structure["shared"];
  selectedId: string | null;
  incomplete: Set<string>;
  can: { edit: boolean; structure: boolean };
  /** Wide screens: the list floats over the content; closed it is a thin strip of icons. */
  panel: { open: boolean; onOpenChange: (open: boolean) => void };
  onSelect: (block: PlacedBlock) => void;
  onSelectNew: (id: string) => void;
}) {
  const { edit: canEdit, structure: canStructure } = can;
  const { open, onOpenChange } = panel;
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
                    can={{ edit: canEdit, structure: canStructure }}
                    busy={busy}
                    actions={{
                      select: () => choose(block),
                      move: (direction) => move(block, direction),
                      toggleVisible: () =>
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
                        ),
                      duplicate: () => {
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
                      },
                      share: () => {
                        setShareName(componentDef(block.component)?.label ?? "");
                        setSharing(block);
                      },
                      unshare: () => {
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
                      },
                      remove: () => setRemoving(block),
                    }}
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
