import { useRouter } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  CircleCheck,
  CircleOff,
  GripVertical,
  ListPlus,
  Pencil,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { useEffect, useState, type DragEvent, type FormEvent, type HTMLAttributes } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { ActiveStatusBadge } from "@/components/admin/active-status-badge";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { EmptyState } from "@/components/admin/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useFormSubmit } from "@/hooks/use-form-submit";
import {
  deleteAttribute,
  deleteOption,
  moveItem,
  reorderItems,
  saveAttribute,
  saveOption,
  setAttributeStatus,
  setOptionStatus,
} from "@/lib/catalog/categories.functions";
import { attributeFormSchema, optionFormSchema } from "@/lib/catalog/schemas";
import { activeStatusLabels, type Attribute, type AttributeOption } from "@/lib/catalog/types";

const MAX_ATTRIBUTES = 6;

type Outcome = { ok: true } | { ok: false; message: string };
type DragProps = Pick<
  HTMLAttributes<HTMLLIElement>,
  "draggable" | "onDragStart" | "onDragOver" | "onDrop" | "onDragEnd"
> & { "data-reorder-id"?: string };

function useDragReorder(
  kind: "attribute" | "option",
  parentId: string,
  items: { id: string }[],
  enabled: boolean,
) {
  const router = useRouter();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = items.map((item) => item.id);
  const idsKey = ids.join("|");
  const [orderedIds, setOrderedIds] = useState(ids);

  useEffect(() => setOrderedIds(idsKey ? idsKey.split("|") : []), [idsKey]);
  const orderedItems = [...items].sort(
    (left, right) => orderedIds.indexOf(left.id) - orderedIds.indexOf(right.id),
  );

  function props(id: string): DragProps {
    return {
      "data-reorder-id": id,
      draggable: enabled && items.length > 1,
      onDragStart: (event: DragEvent<HTMLLIElement>) => {
        event.stopPropagation();
        if (!(event.target instanceof Element) || !event.target.closest("[data-reorder-handle]")) {
          event.preventDefault();
          return;
        }
        if (!enabled || items.length < 2) return;
        setDraggingId(id);
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", id);
      },
      onDragOver: (event: DragEvent<HTMLLIElement>) => {
        if (draggingId) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setOverId(id);
        }
      },
      onDrop: (event: DragEvent<HTMLLIElement>) => {
        event.stopPropagation();
        event.preventDefault();
        const sourceId = draggingId ?? event.dataTransfer.getData("text/plain");
        setDraggingId(null);
        setOverId(null);
        if (!enabled || !sourceId || sourceId === id || busy) return;

        const nextIds = orderedItems.map((item) => item.id);
        const from = nextIds.indexOf(sourceId);
        const to = nextIds.indexOf(id);
        if (from < 0 || to < 0) return;
        nextIds.splice(from, 1);
        nextIds.splice(to, 0, sourceId);
        const list = event.currentTarget.parentElement;
        const oldPositions = new Map<string, number>();
        list?.querySelectorAll<HTMLElement>("[data-reorder-id]").forEach((element) => {
          oldPositions.set(element.dataset["reorderId"] ?? "", element.getBoundingClientRect().top);
        });
        setOrderedIds(nextIds);
        requestAnimationFrame(() => {
          if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
          list?.querySelectorAll<HTMLElement>("[data-reorder-id]").forEach((element) => {
            const oldTop = oldPositions.get(element.dataset["reorderId"] ?? "");
            if (oldTop === undefined) return;
            const delta = oldTop - element.getBoundingClientRect().top;
            if (delta !== 0)
              element.animate(
                [{ transform: `translateY(${delta}px)` }, { transform: "translateY(0)" }],
                { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
              );
          });
        });

        void (async () => {
          setBusy(true);
          try {
            const result = await reorderItems({ data: { kind, parentId, orderedIds: nextIds } });
            if (!result.ok) {
              setOrderedIds(ids);
              toast.error(result.message);
              return;
            }
            toast.success("Ordem atualizada.");
            await router.invalidate();
          } catch {
            setOrderedIds(ids);
            toast.error("Não foi possível alterar a ordem. Verifique a ligação e tente novamente.");
          } finally {
            setBusy(false);
          }
        })();
      },
      onDragEnd: (event: DragEvent<HTMLLIElement>) => {
        event.stopPropagation();
        setDraggingId(null);
        setOverId(null);
      },
    };
  }

  return { props, draggingId, overId, orderedItems };
}

/** Runs a change, tells the user how it went and refreshes the page data. */
function useChange() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<Outcome>, success: string) {
    setBusy(true);
    const result = await action();
    setBusy(false);

    if (!result.ok) {
      toast.error(result.message);
      return false;
    }
    toast.success(success);
    await router.invalidate();
    return true;
  }

  return { busy, run };
}

/** Attributes of a category and the options of each one. */
export function AttributesPanel({
  categoryId,
  attributes,
  canEdit,
}: {
  categoryId: string;
  attributes: Attribute[];
  canEdit: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const attributeDrag = useDragReorder("attribute", categoryId, attributes, canEdit);

  return (
    <section aria-labelledby="attributes-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="attributes-title" className="font-display text-xl text-foreground">
            Atributos e opções
          </h2>
          <p className="text-sm text-muted-foreground">
            Cada variação de um produto escolhe uma opção por atributo (por exemplo, tamanho A4).
          </p>
        </div>
        {canEdit && !adding && attributes.length > 0 && attributes.length < MAX_ATTRIBUTES ? (
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Novo atributo
          </Button>
        ) : null}
      </div>

      {adding ? (
        <div className="rounded-2xl border border-border bg-card p-4">
          <AttributeForm categoryId={categoryId} onDone={() => setAdding(false)} />
        </div>
      ) : null}

      {attributes.length === 0 && !adding ? (
        <EmptyState
          icon={ListPlus}
          title="Ainda sem atributos"
          description={
            canEdit
              ? "Adicione atributos como tamanho, cor ou tipo de papel para organizar as variações dos produtos desta categoria."
              : "Esta categoria ainda não tem atributos para distinguir as variações dos seus produtos."
          }
          action={
            canEdit ? (
              <Button onClick={() => setAdding(true)}>
                <Plus aria-hidden="true" />
                Criar primeiro atributo
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-4">
          {attributeDrag.orderedItems.map((attribute) => (
            <AttributeCard
              key={attribute.id}
              attribute={attribute}
              canEdit={canEdit}
              dragProps={attributeDrag.props(attribute.id)}
              isDragging={attributeDrag.draggingId === attribute.id}
              isDropTarget={attributeDrag.overId === attribute.id}
            />
          ))}
        </ul>
      )}
      {attributes.length >= MAX_ATTRIBUTES ? (
        <p className="text-xs text-muted-foreground">
          Limite de {MAX_ATTRIBUTES} atributos por categoria atingido.
        </p>
      ) : null}
    </section>
  );
}

function AttributeCard({
  attribute,
  canEdit,
  dragProps,
  isDragging,
  isDropTarget,
}: {
  attribute: Attribute;
  canEdit: boolean;
  dragProps: DragProps;
  isDragging: boolean;
  isDropTarget: boolean;
}) {
  const change = useChange();
  const [editing, setEditing] = useState(false);
  const [addingOption, setAddingOption] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inactive = attribute.status === "inactive";
  const optionDrag = useDragReorder("option", attribute.id, attribute.options, canEdit);

  return (
    <li
      {...dragProps}
      className={`rounded-2xl border bg-card p-4 transition-all duration-200 ease-out ${
        isDragging
          ? "scale-[0.98] border-argila opacity-50 shadow-md"
          : isDropTarget
            ? "border-argila border-dashed bg-areia"
            : "border-border"
      }`}
    >
      {editing ? (
        <AttributeForm
          categoryId={attribute.categoryId}
          attribute={attribute}
          onDone={() => setEditing(false)}
        />
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            {canEdit ? (
              <span
                data-reorder-handle
                className="mt-0.5 inline-flex cursor-grab active:cursor-grabbing"
                aria-label="Arrastar para reordenar"
              >
                <GripVertical
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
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
              </div>
              <div className="mt-1 flex flex-wrap gap-2">
                {attribute.required ? <Badge variant="secondary">Obrigatório</Badge> : null}
              </div>
            </div>
          </div>

          {canEdit ? (
            <div className="flex flex-wrap gap-1">
              {!addingOption ? (
                <IconTooltipButton
                  label="Nova opção"
                  icon={Plus}
                  onClick={() => setAddingOption(true)}
                />
              ) : null}
              <IconTooltipButton
                label="Editar atributo"
                icon={Pencil}
                onClick={() => setEditing(true)}
              />
              <IconTooltipButton
                label={inactive ? "Reativar atributo" : "Inativar atributo"}
                icon={inactive ? CircleCheck : CircleOff}
                disabled={change.busy}
                onClick={() =>
                  void change.run(
                    () =>
                      setAttributeStatus({
                        data: { id: attribute.id, status: inactive ? "active" : "inactive" },
                      }),
                    inactive
                      ? `Atributo «${attribute.name}» reativado.`
                      : `Atributo «${attribute.name}» inativado.`,
                  )
                }
              />
              <IconTooltipButton
                label="Eliminar atributo"
                icon={Trash2}
                destructive
                onClick={() => setConfirmDelete(true)}
              />
            </div>
          ) : null}
        </div>
      )}

      {attribute.options.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {optionDrag.orderedItems.map((option, index) => (
            <OptionRow
              key={option.id}
              option={option}
              canEdit={canEdit}
              dragProps={optionDrag.props(option.id)}
              isDragging={optionDrag.draggingId === option.id}
              isDropTarget={optionDrag.overId === option.id}
              position={index}
              itemCount={optionDrag.orderedItems.length}
            />
          ))}
        </ul>
      ) : null}

      {canEdit ? (
        addingOption ? (
          <div className="mt-3 rounded-lg border border-border bg-background p-3">
            <OptionForm attributeId={attribute.id} onDone={() => setAddingOption(false)} />
          </div>
        ) : null
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        destructive
        busy={change.busy}
        title="Eliminar atributo?"
        description={
          <p>
            O atributo «{attribute.name}» e as suas opções serão eliminados. Se já foi usado em
            variações, não é possível eliminá-lo: inative-o.
          </p>
        }
        confirmLabel="Eliminar atributo"
        onConfirm={() =>
          change.run(
            () => deleteAttribute({ data: { id: attribute.id } }),
            `Atributo «${attribute.name}» eliminado.`,
          )
        }
      />
    </li>
  );
}

function IconTooltipButton({
  label,
  icon: Icon,
  onClick,
  disabled = false,
  destructive = false,
}: {
  label: string;
  icon: typeof Pencil;
  onClick: () => void;
  disabled?: boolean;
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

function OptionRow({
  option,
  canEdit,
  dragProps,
  isDragging,
  isDropTarget,
  position,
  itemCount,
}: {
  option: AttributeOption;
  canEdit: boolean;
  dragProps: DragProps;
  isDragging: boolean;
  isDropTarget: boolean;
  position: number;
  itemCount: number;
}) {
  const change = useChange();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inactive = option.status === "inactive";

  if (editing) {
    return (
      <li {...dragProps} className="rounded-lg border border-border bg-background p-3">
        <OptionForm
          attributeId={option.attributeId}
          option={option}
          onDone={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li
      {...dragProps}
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 transition-all duration-200 ease-out ${
        isDragging
          ? "scale-[0.98] border-argila opacity-50 shadow-md"
          : isDropTarget
            ? "border-argila border-dashed bg-areia"
            : "border-border"
      }`}
    >
      <span className="flex min-w-0 items-center gap-2 text-sm">
        {canEdit ? (
          <span
            data-reorder-handle
            className="inline-flex cursor-grab active:cursor-grabbing"
            aria-label="Arrastar para reordenar"
          >
            <GripVertical className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </span>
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
      </span>

      {canEdit ? (
        <span className="flex flex-wrap gap-1">
          <IconTooltipButton
            label="Mover opção para cima"
            icon={ArrowUp}
            disabled={change.busy || position === 0}
            onClick={() =>
              void change.run(
                () => moveItem({ data: { kind: "option", id: option.id, direction: "up" } }),
                "Ordem atualizada.",
              )
            }
          />
          <IconTooltipButton
            label="Mover opção para baixo"
            icon={ArrowDown}
            disabled={change.busy || position === itemCount - 1}
            onClick={() =>
              void change.run(
                () => moveItem({ data: { kind: "option", id: option.id, direction: "down" } }),
                "Ordem atualizada.",
              )
            }
          />
          <IconTooltipButton label="Editar opção" icon={Pencil} onClick={() => setEditing(true)} />
          <IconTooltipButton
            label={inactive ? "Reativar opção" : "Inativar opção"}
            icon={inactive ? CircleCheck : CircleOff}
            disabled={change.busy}
            onClick={() =>
              void change.run(
                () =>
                  setOptionStatus({
                    data: { id: option.id, status: inactive ? "active" : "inactive" },
                  }),
                inactive
                  ? `Opção «${option.name}» reativada.`
                  : `Opção «${option.name}» inativada.`,
              )
            }
          />
          <IconTooltipButton
            label="Eliminar opção"
            icon={Trash2}
            destructive
            onClick={() => setConfirmDelete(true)}
          />
        </span>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        destructive
        busy={change.busy}
        title="Eliminar opção?"
        description={
          <p>
            A opção «{option.name}» será eliminada. Se já foi usada em variações, não é possível
            eliminá-la: inative-a.
          </p>
        }
        confirmLabel="Eliminar opção"
        onConfirm={() =>
          change.run(
            () => deleteOption({ data: { id: option.id } }),
            `Opção «${option.name}» eliminada.`,
          )
        }
      />
    </li>
  );
}

function AttributeForm({
  categoryId,
  attribute,
  onDone,
}: {
  categoryId: string;
  attribute?: Attribute;
  onDone: () => void;
}) {
  const router = useRouter();
  const form = useFormSubmit();
  const [name, setName] = useState(attribute?.name ?? "");
  const [required, setRequired] = useState(attribute?.required ?? false);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void form.submit(
      attributeFormSchema,
      { name, required },
      (data) => saveAttribute({ data: { ...data, id: attribute?.id ?? null, categoryId } }),
      async () => {
        toast.success(attribute ? "Atributo guardado." : "Atributo criado.");
        await router.invalidate();
        onDone();
      },
    );
  }

  return (
    <form ref={form.formRef} onSubmit={onSubmit} noValidate className="space-y-3">
      <Field
        id={`attribute-name-${attribute?.id ?? "new"}`}
        label="Nome do atributo"
        required
        hint="Por exemplo: Tamanho, Cor, Papel."
        error={form.errors["name"]}
        value={name}
        disabled={form.busy}
        maxLength={40}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="flex items-center gap-2">
        <Checkbox
          id={`attribute-required-${attribute?.id ?? "new"}`}
          checked={required}
          disabled={form.busy}
          onCheckedChange={(checked) => setRequired(checked === true)}
        />
        <Label
          htmlFor={`attribute-required-${attribute?.id ?? "new"}`}
          className="text-sm font-normal"
        >
          Obrigatório em todas as variações ativas
        </Label>
      </div>
      <FormError message={form.error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={form.busy}>
          <Save aria-hidden="true" />
          {form.busy ? "A salvar…" : "Salvar"}
        </Button>
        <Button type="button" variant="outline" disabled={form.busy} onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function OptionForm({
  attributeId,
  option,
  onDone,
}: {
  attributeId: string;
  option?: AttributeOption;
  onDone: () => void;
}) {
  const router = useRouter();
  const form = useFormSubmit();
  const key = option?.id ?? `new-${attributeId}`;
  const [name, setName] = useState(option?.name ?? "");
  const [shortCode, setShortCode] = useState(option?.shortCode ?? "");
  const [swatch, setSwatch] = useState(option?.swatch ?? "");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void form.submit(
      optionFormSchema,
      { name, shortCode, swatch },
      (data) => saveOption({ data: { ...data, id: option?.id ?? null, attributeId } }),
      async () => {
        toast.success(option ? "Opção guardada." : "Opção criada.");
        await router.invalidate();
        onDone();
      },
    );
  }

  return (
    <form ref={form.formRef} onSubmit={onSubmit} noValidate className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          id={`option-name-${key}`}
          label="Nome"
          required
          error={form.errors["name"]}
          value={name}
          disabled={form.busy}
          maxLength={40}
          onChange={(event) => setName(event.target.value)}
        />
        <Field
          id={`option-code-${key}`}
          label="Código curto"
          hint="Opcional. Ajuda a sugerir o SKU (ex.: A4)."
          error={form.errors["shortCode"]}
          value={shortCode}
          disabled={form.busy}
          maxLength={12}
          onChange={(event) => setShortCode(event.target.value)}
        />
        <Field
          id={`option-swatch-${key}`}
          label="Cor (opcional)"
          hint="Formato #RRGGBB."
          error={form.errors["swatch"]}
          value={swatch}
          disabled={form.busy}
          maxLength={7}
          placeholder="#D9412E"
          onChange={(event) => setSwatch(event.target.value)}
        />
      </div>
      <FormError message={form.error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={form.busy}>
          <Save aria-hidden="true" />
          {form.busy ? "A salvar…" : "Salvar"}
        </Button>
        <Button type="button" variant="outline" disabled={form.busy} onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
