import { useRouter } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, GripVertical, Plus, Save } from "lucide-react";
import { useState, type DragEvent, type FormEvent, type HTMLAttributes } from "react";
import { toast } from "sonner";

import { Field, FormError } from "@/components/admin/auth-shell";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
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
>;

function useDragReorder(
  kind: "attribute" | "option",
  parentId: string,
  items: { id: string }[],
  enabled: boolean,
) {
  const router = useRouter();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function props(id: string): DragProps {
    return {
      draggable: enabled && items.length > 1,
      onDragStart: (event: DragEvent<HTMLLIElement>) => {
        event.stopPropagation();
        if (!enabled || items.length < 2) return;
        setDraggingId(id);
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", id);
      },
      onDragOver: (event: DragEvent<HTMLLIElement>) => {
        if (draggingId) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        }
      },
      onDrop: (event: DragEvent<HTMLLIElement>) => {
        event.stopPropagation();
        event.preventDefault();
        const sourceId = draggingId ?? event.dataTransfer.getData("text/plain");
        setDraggingId(null);
        if (!enabled || !sourceId || sourceId === id || busy) return;

        const orderedIds = items.map((item) => item.id);
        const from = orderedIds.indexOf(sourceId);
        const to = orderedIds.indexOf(id);
        if (from < 0 || to < 0) return;
        orderedIds.splice(from, 1);
        orderedIds.splice(to, 0, sourceId);

        void (async () => {
          setBusy(true);
          try {
            const result = await reorderItems({ data: { kind, parentId, orderedIds } });
            if (!result.ok) {
              toast.error(result.message);
              return;
            }
            toast.success("Ordem atualizada.");
            await router.invalidate();
          } catch {
            toast.error("Não foi possível alterar a ordem. Verifique a ligação e tente novamente.");
          } finally {
            setBusy(false);
          }
        })();
      },
      onDragEnd: (event: DragEvent<HTMLLIElement>) => {
        event.stopPropagation();
        setDraggingId(null);
      },
    };
  }

  return { props, draggingId };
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
            {canEdit ? " Arraste os itens para mudar a posição ou use as setas." : ""}
          </p>
        </div>
        {canEdit && !adding && attributes.length < MAX_ATTRIBUTES ? (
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
        <p className="rounded-2xl border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
          Esta categoria ainda não tem atributos.
        </p>
      ) : (
        <ul className="space-y-4">
          {attributes.map((attribute, index) => (
            <AttributeCard
              key={attribute.id}
              attribute={attribute}
              canEdit={canEdit}
              isFirst={index === 0}
              isLast={index === attributes.length - 1}
              dragProps={attributeDrag.props(attribute.id)}
              isDragging={attributeDrag.draggingId === attribute.id}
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
  isFirst,
  isLast,
  dragProps,
  isDragging,
}: {
  attribute: Attribute;
  canEdit: boolean;
  isFirst: boolean;
  isLast: boolean;
  dragProps: DragProps;
  isDragging: boolean;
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
      className={`rounded-2xl border border-border bg-card p-4 ${isDragging ? "opacity-50" : ""}`}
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
              <GripVertical
                className="mt-0.5 size-4 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing"
                aria-hidden="true"
              />
            ) : null}
            <div className="min-w-0">
              <h3 className="font-medium text-foreground">{attribute.name}</h3>
              <div className="mt-1 flex flex-wrap gap-2">
                <Badge variant="outline">{activeStatusLabels[attribute.status]}</Badge>
                {attribute.required ? <Badge variant="secondary">Obrigatório</Badge> : null}
              </div>
            </div>
          </div>

          {canEdit ? (
            <div className="flex flex-wrap gap-1">
              <MoveButtons
                kind="attribute"
                id={attribute.id}
                isFirst={isFirst}
                isLast={isLast}
                label={attribute.name}
              />
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                Editar
              </Button>
              <Button
                variant="ghost"
                size="sm"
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
              >
                {inactive ? "Reativar" : "Inativar"}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                Eliminar
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <ul className="mt-3 space-y-2">
        {attribute.options.length === 0 ? (
          <li className="text-sm text-muted-foreground">Sem opções.</li>
        ) : (
          attribute.options.map((option, index) => (
            <OptionRow
              key={option.id}
              option={option}
              canEdit={canEdit}
              isFirst={index === 0}
              isLast={index === attribute.options.length - 1}
              dragProps={optionDrag.props(option.id)}
              isDragging={optionDrag.draggingId === option.id}
            />
          ))
        )}
      </ul>

      {canEdit ? (
        addingOption ? (
          <div className="mt-3 rounded-lg border border-border bg-background p-3">
            <OptionForm attributeId={attribute.id} onDone={() => setAddingOption(false)} />
          </div>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => setAddingOption(true)}
          >
            Nova opção
          </Button>
        )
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

function MoveButtons({
  kind,
  id,
  isFirst,
  isLast,
  label,
}: {
  kind: "attribute" | "option";
  id: string;
  isFirst: boolean;
  isLast: boolean;
  label: string;
}) {
  const change = useChange();
  const move = (direction: "up" | "down") =>
    void change.run(() => moveItem({ data: { kind, id, direction } }), "Ordem alterada.");

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Subir ${label}`}
        disabled={isFirst || change.busy}
        onClick={() => move("up")}
      >
        <ArrowUp />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Descer ${label}`}
        disabled={isLast || change.busy}
        onClick={() => move("down")}
      >
        <ArrowDown />
      </Button>
    </>
  );
}

function OptionRow({
  option,
  canEdit,
  isFirst,
  isLast,
  dragProps,
  isDragging,
}: {
  option: AttributeOption;
  canEdit: boolean;
  isFirst: boolean;
  isLast: boolean;
  dragProps: DragProps;
  isDragging: boolean;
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
      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 ${
        isDragging ? "opacity-50" : ""
      }`}
    >
      <span className="flex min-w-0 items-center gap-2 text-sm">
        {canEdit ? (
          <GripVertical
            className="size-4 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing"
            aria-hidden="true"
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
        <Badge variant="outline">{activeStatusLabels[option.status]}</Badge>
      </span>

      {canEdit ? (
        <span className="flex flex-wrap gap-1">
          <MoveButtons
            kind="option"
            id={option.id}
            isFirst={isFirst}
            isLast={isLast}
            label={option.name}
          />
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            Editar
          </Button>
          <Button
            variant="ghost"
            size="sm"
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
          >
            {inactive ? "Reativar" : "Inativar"}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
            Eliminar
          </Button>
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
