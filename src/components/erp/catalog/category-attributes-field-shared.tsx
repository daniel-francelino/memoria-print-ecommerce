import { KeyboardSensor, PointerSensor, useSensor, useSensors, type Modifier } from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Check, GripVertical, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/shared/ui/button";

export const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

export function useSortableSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
}

export function EditorBox({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-border bg-background p-3">{children}</div>;
}

export function DragHandle({
  setRef,
  listeners,
  attributes,
}: {
  setRef: (element: HTMLElement | null) => void;
  listeners: Record<string, unknown> | undefined;
  attributes: Record<string, unknown>;
}) {
  return (
    <button
      type="button"
      ref={setRef}
      aria-label="Arrastar para reordenar"
      className="inline-flex shrink-0 cursor-grab touch-none rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing"
      {...attributes}
      {...listeners}
    >
      <GripVertical className="size-4" aria-hidden="true" />
    </button>
  );
}

/** Applies on Enter without submitting the category form that contains the editor. */
export const applyOnEnter = (apply: () => void) => (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    apply();
  }
};

export function EditorActions({
  submitLabel,
  onSubmit,
  onCancel,
}: {
  submitLabel: string;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex gap-2">
      <Button type="button" size="sm" onClick={onSubmit}>
        <Check aria-hidden="true" />
        {submitLabel}
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={onCancel}>
        <X aria-hidden="true" />
        Cancelar
      </Button>
    </div>
  );
}
