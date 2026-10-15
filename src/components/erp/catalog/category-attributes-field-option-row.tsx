import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CircleCheck, CircleOff, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import { IconButton } from "@/components/shared/admin/icon-button";
import { Badge } from "@/components/shared/ui/badge";
import {
  type CategoryAttributesDraft,
  type DraftOption,
} from "@/hooks/erp/catalog/use-category-attributes";
import { activeStatusLabels, ActiveStatus } from "@/lib/erp/catalog/types";
import { DragHandle, EditorBox } from "./category-attributes-field-shared";
import { OptionEditor } from "./category-attributes-field-option-editor";

export function OptionRow({
  option,
  attributeKey,
  draft,
  canEdit,
  locked,
  sortable,
}: {
  option: DraftOption;
  attributeKey: string;
  draft: CategoryAttributesDraft;
  canEdit: boolean;
  locked: boolean | undefined;
  sortable: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes: dragAttributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: option.key, disabled: !canEdit || !sortable });
  const inactive = option.status === ActiveStatus.Inactive;
  const style = { transform: CSS.Transform.toString(transform), transition };

  if (editing) {
    return (
      <li ref={setNodeRef} style={style}>
        <EditorBox>
          <OptionEditor
            idKey={option.key}
            initial={option}
            submitLabel="Aplicar"
            onSubmit={(values) => {
              draft.updateOption(attributeKey, option.key, values);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        </EditorBox>
      </li>
    );
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`relative flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 ${
        isDragging ? "z-10 border-argila shadow-md" : "border-border"
      }`}
    >
      <span className="flex min-w-0 items-center gap-2 text-sm">
        {canEdit && sortable ? (
          <DragHandle
            setRef={setActivatorNodeRef}
            listeners={listeners}
            attributes={dragAttributes as unknown as Record<string, unknown>}
          />
        ) : null}
        {option.swatch ? (
          <span
            className="size-4 shrink-0 rounded-full border border-border"
            style={{ backgroundColor: option.swatch }}
            aria-hidden
          />
        ) : null}
        <span className="truncate text-foreground">{option.name}</span>
        {option.shortCode ? (
          <span className="text-xs text-muted-foreground">({option.shortCode})</span>
        ) : null}
        <ActiveStatusBadge status={option.status} label={activeStatusLabels[option.status]} />
        {option.id === null ? <Badge variant="outline">Nova</Badge> : null}
      </span>

      {canEdit ? (
        <span className="flex flex-wrap gap-1">
          <IconButton
            label="Editar opção"
            icon={Pencil}
            disabled={locked}
            onClick={() => setEditing(true)}
          />
          <IconButton
            label={inactive ? "Reativar opção" : "Inativar opção"}
            icon={inactive ? CircleCheck : CircleOff}
            disabled={locked}
            onClick={() =>
              draft.updateOption(attributeKey, option.key, {
                status: inactive ? ActiveStatus.Active : ActiveStatus.Inactive,
              })
            }
          />
          <IconButton
            label="Remover opção"
            icon={Trash2}
            destructive
            disabled={locked}
            onClick={() => draft.removeOption(attributeKey, option.key)}
          />
        </span>
      ) : null}
    </li>
  );
}
