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
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Check,
  CircleCheck,
  CircleOff,
  GripVertical,
  ListPlus,
  Pencil,
  Plus,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";

import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { Field } from "@/components/admin/auth-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  MAX_ATTRIBUTES,
  type AttributeValues,
  type CategoryAttributesDraft,
  type DraftAttribute,
  type DraftOption,
  type OptionValues,
} from "@/hooks/use-category-attributes";
import { zodFieldErrors } from "@/lib/forms";
import { attributeFormSchema, optionFormSchema } from "@/lib/catalog/schemas";
import { activeStatusLabels } from "@/lib/catalog/types";

const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

function useSortableSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
}

/** Attributes and options of a category; every edit stays in the local draft until saved. */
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
          <h2 id="attributes-title" className="font-display text-xl text-foreground">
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

function EditorBox({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-border bg-background p-3">{children}</div>;
}

function DragHandle({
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

function AttributeCard({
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
  const inactive = attribute.status === "inactive";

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
              <IconAction
                label="Nova opção"
                icon={Plus}
                disabled={locked || addingOption}
                onClick={() => setAddingOption(true)}
              />
              <IconAction
                label="Editar atributo"
                icon={Pencil}
                disabled={locked}
                onClick={() => setEditing(true)}
              />
              <IconAction
                label={inactive ? "Reativar atributo" : "Inativar atributo"}
                icon={inactive ? CircleCheck : CircleOff}
                disabled={locked}
                onClick={() =>
                  draft.updateAttribute(attribute.key, { status: inactive ? "active" : "inactive" })
                }
              />
              <IconAction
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

function OptionRow({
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
  const inactive = option.status === "inactive";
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
          <IconAction
            label="Editar opção"
            icon={Pencil}
            disabled={locked}
            onClick={() => setEditing(true)}
          />
          <IconAction
            label={inactive ? "Reativar opção" : "Inativar opção"}
            icon={inactive ? CircleCheck : CircleOff}
            disabled={locked}
            onClick={() =>
              draft.updateOption(attributeKey, option.key, {
                status: inactive ? "active" : "inactive",
              })
            }
          />
          <IconAction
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

function IconAction({
  label,
  icon: Icon,
  onClick,
  disabled = false,
  destructive = false,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean | undefined;
  destructive?: boolean;
}) {
  return (
    <TooltipProvider delayDuration={250}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={label}
            disabled={disabled}
            className={destructive ? "text-destructive hover:text-destructive" : undefined}
            onClick={onClick}
          >
            <Icon aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** Applies on Enter without submitting the category form that contains the editor. */
const applyOnEnter = (apply: () => void) => (event: KeyboardEvent<HTMLDivElement>) => {
  if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    apply();
  }
};

function EditorActions({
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

function AttributeEditor({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: DraftAttribute;
  submitLabel: string;
  onSubmit: (values: AttributeValues) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [required, setRequired] = useState(initial?.required ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const key = initial?.key ?? "new";

  function apply() {
    const parsed = attributeFormSchema.safeParse({ name, required });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    onSubmit(parsed.data);
  }

  return (
    <div className="space-y-3" onKeyDown={applyOnEnter(apply)}>
      <Field
        id={`attribute-name-${key}`}
        label="Nome do atributo"
        required
        hint="Por exemplo: Tamanho, Cor, Papel."
        error={errors["name"]}
        value={name}
        maxLength={40}
        autoFocus
        onChange={(event) => setName(event.target.value)}
      />
      <div className="flex items-center gap-2">
        <Checkbox
          id={`attribute-required-${key}`}
          checked={required}
          onCheckedChange={(checked) => setRequired(checked === true)}
        />
        <Label htmlFor={`attribute-required-${key}`} className="text-sm font-normal">
          Obrigatório em todas as variações ativas
        </Label>
      </div>
      <EditorActions submitLabel={submitLabel} onSubmit={apply} onCancel={onCancel} />
    </div>
  );
}

function OptionEditor({
  idKey,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  idKey: string;
  initial?: DraftOption;
  submitLabel: string;
  onSubmit: (values: OptionValues) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [shortCode, setShortCode] = useState(initial?.shortCode ?? "");
  const [swatch, setSwatch] = useState(initial?.swatch ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  function apply() {
    const parsed = optionFormSchema.safeParse({ name, shortCode, swatch });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    onSubmit({
      name: parsed.data.name,
      shortCode: parsed.data.shortCode ?? "",
      swatch: parsed.data.swatch ?? "",
    });
  }

  return (
    <div className="space-y-3" onKeyDown={applyOnEnter(apply)}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          id={`option-name-${idKey}`}
          label="Nome"
          required
          error={errors["name"]}
          value={name}
          maxLength={40}
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
        <Field
          id={`option-code-${idKey}`}
          label="Código curto"
          hint="Opcional. Ajuda a sugerir o SKU (ex.: A4)."
          error={errors["shortCode"]}
          value={shortCode}
          maxLength={12}
          onChange={(event) => setShortCode(event.target.value)}
        />
        <Field
          id={`option-swatch-${idKey}`}
          label="Cor (opcional)"
          hint="Formato #RRGGBB."
          error={errors["swatch"]}
          value={swatch}
          maxLength={7}
          placeholder="#D9412E"
          onChange={(event) => setSwatch(event.target.value)}
        />
      </div>
      <EditorActions submitLabel={submitLabel} onSubmit={apply} onCancel={onCancel} />
    </div>
  );
}
