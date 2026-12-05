import { DndContext, closestCenter } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CircleCheck, CircleOff, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ActiveStatusBadge } from "@/components/erp/catalog/active-status-badge";
import { IconButton } from "@/components/shared/admin/icon-button";
import { Badge } from "@/components/shared/ui/badge";
import type {
  CategoryAttributesDraft,
  DraftAttribute,
} from "@/hooks/erp/catalog/use-category-attributes";
import { activeStatusLabels, ActiveStatus } from "@/lib/erp/catalog/types";
import { DragHandle, EditorBox } from "./category-attributes-field-shared";
import { AttributeEditor } from "./category-attributes-field-attribute-editor";
import { OptionEditor } from "./category-attributes-field-option-editor";
import { OptionRow } from "./category-attributes-field-option-row";
import { verticalOnly } from "@/lib/erp/catalog/sortable";
import { useSortableSensors } from "@/hooks/erp/catalog/use-sortable-sensors";

export function AttributeCard({
  attribute,
  draft,
  canEdit,
  locked,
  sortable,
}: {
  attribute: DraftAttribute;
  draft: CategoryAttributesDraft;
  canEdit: boolean;
  locked: boolean | undefined;
  sortable: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [addingOption, setAddingOption] = useState(false);
  const sensors = useSortableSensors();
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes: dragAttributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: attribute.key, disabled: !canEdit || !sortable });
  const inactive = attribute.status === ActiveStatus.Inactive;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative rounded-2xl border bg-card p-4 ${
        isDragging ? "z-10 border-argila shadow-lg" : "border-border"
      }`}
    >
      {editing ? (
        <EditorBox>
          <AttributeEditor
            initial={attribute}
            submitLabel="Aplicar"
            onSubmit={(values) => {
              draft.updateAttribute(attribute.key, values);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        </EditorBox>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            {canEdit && sortable ? (
              <span className="mt-0.5 inline-flex">
                <DragHandle
                  setRef={setActivatorNodeRef}
                  listeners={listeners}
                  attributes={dragAttributes as unknown as Record<string, unknown>}
                />
              </span>
            ) : null}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-medium text-foreground">{attribute.name}</h3>
                <ActiveStatusBadge
                  status={attribute.status}
                  label={activeStatusLabels[attribute.status]}
                />
                {attribute.required ? <Badge variant="secondary">Obrigatório</Badge> : null}
                {attribute.id === null ? <Badge variant="outline">Novo</Badge> : null}
              </div>
            </div>
          </div>

          {canEdit ? (
            <div className="flex flex-wrap gap-1">
              <IconButton
                label="Nova opção"
                icon={Plus}
                disabled={locked || addingOption}
                onClick={() => setAddingOption(true)}
              />
              <IconButton
                label="Editar atributo"
                icon={Pencil}
                disabled={locked}
                onClick={() => setEditing(true)}
              />
              <IconButton
                label={inactive ? "Reativar atributo" : "Inativar atributo"}
                icon={inactive ? CircleCheck : CircleOff}
                disabled={locked}
                onClick={() =>
                  draft.updateAttribute(attribute.key, {
                    status: inactive ? ActiveStatus.Active : ActiveStatus.Inactive,
                  })
                }
              />
              <IconButton
                label="Remover atributo"
                icon={Trash2}
                destructive
                disabled={locked}
                onClick={() => draft.removeAttribute(attribute.key)}
              />
            </div>
          ) : null}
        </div>
      )}

      {attribute.options.length > 0 ? (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[verticalOnly]}
          onDragEnd={({ active, over }) => {
            if (over && active.id !== over.id) {
              draft.moveOption(attribute.key, String(active.id), String(over.id));
            }
          }}
        >
          <SortableContext
            items={attribute.options.map((option) => option.key)}
            strategy={verticalListSortingStrategy}
          >
            <ul className="mt-3 space-y-2">
              {attribute.options.map((option) => (
                <OptionRow
                  key={option.key}
                  option={option}
                  attributeKey={attribute.key}
                  draft={draft}
                  canEdit={canEdit}
                  locked={locked}
                  sortable={attribute.options.length > 1}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      ) : null}

      {canEdit && addingOption ? (
        <div className="mt-3">
          <EditorBox>
            <OptionEditor
              idKey={`new-${attribute.key}`}
              submitLabel="Adicionar"
              onSubmit={(values) => {
                draft.addOption(attribute.key, values);
                setAddingOption(false);
              }}
              onCancel={() => setAddingOption(false)}
            />
          </EditorBox>
        </div>
      ) : null}
    </li>
  );
}
