import { DndContext, closestCenter, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ListPlus, Plus, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/shared/ui/button";
import {
  MAX_ATTRIBUTES,
  type CategoryAttributesDraft,
} from "@/hooks/erp/catalog/use-category-attributes";
import { EditorBox } from "./category-attributes-field-shared";
import { AttributeCard } from "./category-attributes-field-attribute-card";
import { AttributeEditor } from "./category-attributes-field-attribute-editor";
import { verticalOnly } from "@/lib/erp/catalog/sortable";
import { useSortableSensors } from "@/hooks/erp/catalog/use-sortable-sensors";

export function CategoryAttributesField({
  draft,
  canEdit,
  disabled,
}: {
  draft: CategoryAttributesDraft;
  canEdit: boolean;
  disabled?: boolean | undefined;
}) {
  const [adding, setAdding] = useState(false);
  const sensors = useSortableSensors();
  const { attributes } = draft;
  const locked = !canEdit || disabled;

  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) draft.moveAttribute(String(active.id), String(over.id));
  }

  return (
    <section aria-labelledby="attributes-title" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="attributes-title"
            className="flex items-center gap-2 heading-card text-foreground"
          >
            <SlidersHorizontal className="size-5 text-muted-foreground" aria-hidden="true" />
            Atributos e opções
          </h2>
          <p className="text-sm text-muted-foreground">
            Cada variação de um produto escolhe uma opção por atributo (por exemplo, tamanho A4).
          </p>
        </div>
        {canEdit ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || adding || !draft.canAddAttribute}
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden="true" />
            Novo atributo
          </Button>
        ) : null}
      </div>

      {adding ? (
        <EditorBox>
          <AttributeEditor
            submitLabel="Adicionar"
            onSubmit={(values) => {
              draft.addAttribute(values);
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
          />
        </EditorBox>
      ) : null}

      {attributes.length === 0 && !adding ? (
        <div className="flex items-center gap-3 rounded-lg border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
          <ListPlus className="size-5 shrink-0" aria-hidden="true" />
          {canEdit
            ? "Adicione atributos como tamanho, cor ou tipo de papel para organizar as variações dos produtos desta categoria."
            : "Esta categoria ainda não tem atributos para distinguir as variações dos seus produtos."}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[verticalOnly]}
          onDragEnd={onDragEnd}
        >
          <SortableContext
            items={attributes.map((item) => item.key)}
            strategy={verticalListSortingStrategy}
          >
            <ul className="space-y-3">
              {attributes.map((attribute) => (
                <AttributeCard
                  key={attribute.key}
                  attribute={attribute}
                  draft={draft}
                  canEdit={canEdit}
                  locked={locked}
                  sortable={attributes.length > 1}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      {attributes.length >= MAX_ATTRIBUTES ? (
        <p className="text-xs text-muted-foreground">
          Limite de {MAX_ATTRIBUTES} atributos por categoria atingido.
        </p>
      ) : null}
    </section>
  );
}
