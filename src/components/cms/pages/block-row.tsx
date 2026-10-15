import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Library,
  Link2Off,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { componentIcon } from "@/components/cms/editor/component-icons";
import { Button } from "@/components/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/shared/ui/dropdown-menu";
import { can } from "@/lib/shared/auth/actions";
import { componentDef } from "@/lib/shared/content/blocks";
import type { PlacedBlock } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";

/** What a block row can do; the list decides how each one is done. */
type BlockActions = {
  select: () => void;
  move: (direction: -1 | 1) => void;
  toggleVisible: () => void;
  duplicate: () => void;
  share: () => void;
  unshare: () => void;
  remove: () => void;
};

export function BlockRow({
  block,
  index,
  count,
  current,
  incomplete,
  can,
  busy,
  actions,
}: {
  block: PlacedBlock;
  index: number;
  count: number;
  current: boolean;
  incomplete: boolean;
  can: { edit: boolean; structure: boolean };
  busy: boolean;
  actions: BlockActions;
}) {
  const def = componentDef(block.component);
  const Icon = componentIcon(block.component);
  const label = block.name || def?.label || block.component;
  const sortable = useSortable({ id: block.id, disabled: !can.structure || busy });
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
      {can.structure ? (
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
        onClick={actions.select}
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
      {can.edit ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={block.visible ? `Ocultar ${label}` : `Mostrar ${label}`}
          title={block.visible ? "Ocultar" : "Mostrar"}
          disabled={busy}
          onClick={actions.toggleVisible}
        >
          {block.visible ? <Eye aria-hidden /> : <EyeOff aria-hidden />}
        </Button>
      ) : null}
      {can.structure ? (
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
            <DropdownMenuItem disabled={index === 0} onSelect={() => actions.move(-1)}>
              <ArrowUp aria-hidden />
              Subir
            </DropdownMenuItem>
            <DropdownMenuItem disabled={index === count - 1} onSelect={() => actions.move(1)}>
              <ArrowDown aria-hidden />
              Descer
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={actions.duplicate}>
              <Copy aria-hidden />
              Duplicar
            </DropdownMenuItem>
            {block.scope === "shared" ? (
              <DropdownMenuItem onSelect={actions.unshare}>
                <Link2Off aria-hidden />
                Desvincular (cópia só desta página)
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={actions.share}>
                <Library aria-hidden />
                Partilhar com outras páginas
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onSelect={actions.remove}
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
