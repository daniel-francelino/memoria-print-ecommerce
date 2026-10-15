import { Plus } from "lucide-react";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import { type ListField } from "@/lib/shared/content/blocks";
import { emptyTranslatable, type Language, type Translatable } from "@/lib/shared/content/types";
import { RowActions, SortableList, SortableRow, useSortableOrder } from "./sortable-list";
import { Text } from "./block-fields-shared";

export function ListEditor({
  field,
  value,
  onChange,
  errors,
  activeLanguages,
  disabled,
}: {
  field: ListField;
  value: unknown;
  onChange: (next: unknown) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  disabled: boolean;
}) {
  const list = (Array.isArray(value) ? value : []) as Translatable[];
  const fixed = field.min === field.maxItems;
  const order = useSortableOrder({ list, onChange });
  return (
    <fieldset className="space-y-2 rounded-2xl border border-border px-3 pb-3 pt-1">
      <legend className="px-1 text-sm font-semibold text-foreground">
        <span className="inline-flex items-center gap-1.5">
          {field.label}
          {field.hint ? (
            <InfoTip label={`Sobre ${field.label.toLowerCase()}`}>{field.hint}</InfoTip>
          ) : null}
        </span>
      </legend>
      <SortableList order={order}>
        {list.map((item, index) => {
          const label = `${field.itemLabel} ${index + 1}`;
          const id = order.ids[index] ?? `item-${index}`;
          return (
            <SortableRow
              key={id}
              id={id}
              label={label}
              disabled={disabled}
              sortable={list.length > 1}
              className="space-y-2 rounded-xl bg-areia-clara p-2"
            >
              {(handle) => (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 text-sm font-medium text-foreground">
                      {handle}
                      {label}
                    </span>
                    <RowActions
                      label={label}
                      index={index}
                      count={list.length}
                      onStep={(direction) => order.step(index, direction)}
                      onRemove={fixed ? undefined : () => order.remove(index)}
                      removeDisabled={list.length <= field.min}
                      disabled={disabled}
                    />
                  </div>
                  <Text
                    field={{ kind: field.itemKind, max: field.max }}
                    id={`${field.key}-${id}`}
                    path={`${field.key}.${index}`}
                    label={label}
                    value={item}
                    onChange={(next) =>
                      onChange(list.map((entry, position) => (position === index ? next : entry)))
                    }
                    errors={errors}
                    activeLanguages={activeLanguages}
                    disabled={disabled}
                  />
                </>
              )}
            </SortableRow>
          );
        })}
      </SortableList>
      {errors[field.key] ? <p className="text-xs text-destructive">{errors[field.key]}</p> : null}
      {!fixed ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || list.length >= field.maxItems}
          onClick={() => onChange([...list, emptyTranslatable()])}
        >
          <Plus aria-hidden />
          Adicionar {field.itemLabel.toLowerCase()}
        </Button>
      ) : null}
    </fieldset>
  );
}
