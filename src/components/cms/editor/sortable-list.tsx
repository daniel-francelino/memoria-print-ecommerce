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
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { IconButton } from "@/components/shared/admin/icon-button";
import { cn } from "@/lib/shared/utils";

/** Keeps a dragged row on the list's vertical axis. */
const lockToVerticalAxis: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/**
 * Keeps the order the person just chose on screen while it is being saved, so the list does not
 * snap back until the saved order arrives. Call `settle` once the data was reloaded.
 */
export function useOptimisticOrder<T extends { id: string }>(items: T[]) {
  const [pending, setPending] = useState<string[] | null>(null);
  const shown = pending
    ? [...items].sort((a, b) => pending.indexOf(a.id) - pending.indexOf(b.id))
    : items;
  return { shown, hold: setPending, settle: () => setPending(null) };
}

export type SortableOrder = {
  ids: string[];
  /** Moves an entry; `animate` slides the neighbours (drag animates by itself). */
  move: (from: number, to: number, animate?: boolean) => void;
  remove: (index: number) => void;
  slide: boolean;
  /** Moves of one position, for the up/down buttons. */
  step: (index: number, direction: -1 | 1) => void;
};

/**
 * The order of a list whose entries can be dragged or moved with buttons. Entries without an id of
 * their own get one per position, carried along on every move so their state follows them.
 */
export function useSortableOrder<T>({
  list,
  onChange,
  idOf,
}: {
  list: T[];
  onChange: (next: T[]) => void;
  idOf?: (item: T) => string;
}): SortableOrder {
  const generated = useRef<string[]>([]);
  if (!idOf && generated.current.length !== list.length) {
    generated.current = list.map((_, index) => generated.current[index] ?? crypto.randomUUID());
  }
  const ids = idOf ? list.map(idOf) : generated.current;

  const [slide, setSlide] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const move = (from: number, to: number, animate = false) => {
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return;
    if (!idOf) generated.current = arrayMove(generated.current, from, to);
    if (animate) {
      setSlide(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setSlide(false), 400);
    }
    onChange(arrayMove(list, from, to));
  };
  const remove = (index: number) => {
    if (!idOf) generated.current = generated.current.filter((_, position) => position !== index);
    onChange(list.filter((_, position) => position !== index));
  };

  return {
    ids,
    move,
    remove,
    slide,
    step: (index, direction) => move(index, index + direction, true),
  };
}

const Motion = createContext<{ slide: boolean; animate: boolean }>({ slide: false, animate: true });

/** Drag-and-drop container of sortable rows (`SortableRow`), with animated enter, exit and moves. */
export function SortableList({
  order,
  as: Tag = "div",
  className,
  children,
}: {
  order: SortableOrder;
  as?: "div" | "ul" | "ol";
  className?: string;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    order.move(order.ids.indexOf(String(active.id)), order.ids.indexOf(String(over.id)));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[lockToVerticalAxis]}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={order.ids} strategy={verticalListSortingStrategy}>
        <Motion.Provider value={{ slide: order.slide && !reduceMotion, animate: !reduceMotion }}>
          <Tag className={cn("space-y-2", className)}>
            <AnimatePresence initial={false}>{children}</AnimatePresence>
          </Tag>
        </Motion.Provider>
      </SortableContext>
    </DndContext>
  );
}

/** One row of a `SortableList`; `children` receives the drag handle to place in the row. */
export function SortableRow({
  id,
  label,
  disabled = false,
  sortable = true,
  as = "div",
  className,
  children,
}: {
  id: string;
  /** Names the row for the drag handle ("Arrastar {label} para reordenar"). */
  label: string;
  disabled?: boolean;
  /** False when there is nothing to reorder against (a single row). */
  sortable?: boolean;
  as?: "div" | "li";
  className?: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { slide, animate } = useContext(Motion);
  const canDrag = !disabled && sortable;
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: !canDrag });
  const Shell = as === "li" ? motion.li : motion.div;

  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      disabled={!canDrag}
      aria-label={`Arrastar ${label} para reordenar`}
      className={cn(
        "touch-none rounded p-1 text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring",
        canDrag ? "cursor-grab active:cursor-grabbing" : "opacity-40",
      )}
    >
      <GripVertical className="size-4" aria-hidden />
    </button>
  );

  return (
    <Shell
      layout={slide ? "position" : false}
      initial={animate ? { opacity: 0, scale: 0.97 } : false}
      animate={{ opacity: 1, scale: 1 }}
      exit={animate ? { opacity: 0, scale: 0.97 } : { opacity: 0 }}
      transition={{ duration: 0.2, layout: { type: "spring", stiffness: 500, damping: 40 } }}
      className={cn("relative", isDragging && "z-10")}
    >
      <div
        ref={setNodeRef}
        style={{ transform: CSS.Transform.toString(transform), transition }}
        className={cn(className, isDragging && "shadow-lg ring-2 ring-argila")}
      >
        {children(handle)}
      </div>
    </Shell>
  );
}

/** Up, down and (optionally) remove buttons of a row. */
export function RowActions({
  label,
  index,
  count,
  onStep,
  onRemove,
  disabled = false,
  removeDisabled = false,
}: {
  label: string;
  index: number;
  count: number;
  onStep: (direction: -1 | 1) => void;
  /** Omit when the number of rows is fixed. */
  onRemove?: (() => void) | undefined;
  disabled?: boolean;
  removeDisabled?: boolean;
}) {
  return (
    <div className="flex items-center">
      <IconButton
        label={`Subir ${label}`}
        icon={ArrowUp}
        disabled={disabled || index === 0}
        onClick={() => onStep(-1)}
      />
      <IconButton
        label={`Descer ${label}`}
        icon={ArrowDown}
        disabled={disabled || index === count - 1}
        onClick={() => onStep(1)}
      />
      {onRemove ? (
        <IconButton
          label={`Remover ${label}`}
          icon={Trash2}
          destructive
          disabled={disabled || removeDisabled}
          onClick={onRemove}
        />
      ) : null}
    </div>
  );
}
