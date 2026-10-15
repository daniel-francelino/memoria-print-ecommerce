import { InfoTip } from "@/components/shared/admin/info-tip";
import { type ImageRef, type SlotsField } from "@/lib/shared/content/blocks";
import { type Language, type Translatable } from "@/lib/shared/content/types";
import { ImagePickField } from "@/components/cms/media/image-pick-field";
import { RowActions, SortableList, SortableRow, useSortableOrder } from "./sortable-list";
import { type BlockPictures, Text, urlOf } from "./block-fields-shared";

export function SlotsEditor({
  field,
  value,
  onChange,
  errors,
  activeLanguages,
  pictures,
  disabled,
}: {
  field: SlotsField;
  value: unknown;
  onChange: (next: unknown) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  pictures: BlockPictures;
  disabled: boolean;
}) {
  type Slot = { image: ImageRef | null; alt: Translatable };
  const slots = (Array.isArray(value) ? value : []) as Slot[];
  const order = useSortableOrder({ list: slots, onChange });
  const update = (index: number, patch: Partial<Slot>) =>
    onChange(slots.map((slot, position) => (position === index ? { ...slot, ...patch } : slot)));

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
        {slots.map((slot, index) => {
          const label = `${field.itemLabel} ${index + 1}`;
          const id = order.ids[index] ?? `item-${index}`;
          return (
            <SortableRow
              key={id}
              id={id}
              label={label}
              disabled={disabled}
              sortable={slots.length > 1}
              className="space-y-3 rounded-xl bg-areia-clara p-2"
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
                      count={slots.length}
                      onStep={(direction) => order.step(index, direction)}
                      disabled={disabled}
                    />
                  </div>
                  <ImagePickField
                    label={`${label} — imagem`}
                    emptyText="Nenhuma imagem escolhida"
                    value={slot.image}
                    pictureUrl={urlOf(pictures, slot.image)}
                    onChange={(image, url) => {
                      if (image && url !== undefined) pictures.remember(image.versionId, url);
                      update(index, { image });
                    }}
                    disabled={disabled}
                  />
                  <Text
                    field={{ kind: "long", max: field.altMax }}
                    id={`${field.key}-${id}-alt`}
                    path={`${field.key}.${index}.alt`}
                    label={`${label} — texto alternativo`}
                    value={slot.alt}
                    onChange={(alt) => update(index, { alt })}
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
    </fieldset>
  );
}
