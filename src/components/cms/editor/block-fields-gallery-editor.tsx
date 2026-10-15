import { Plus } from "lucide-react";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import { type GalleryField, type ImageRef } from "@/lib/shared/content/blocks";
import { emptyTranslatable, type Language, type Translatable } from "@/lib/shared/content/types";
import { ImagePickField } from "@/components/cms/media/image-pick-field";
import { RowActions, SortableList, SortableRow, useSortableOrder } from "./sortable-list";
import { type BlockPictures, Text, urlOf } from "./block-fields-shared";

/** Images that can be added, removed and moved, each with its alternative text. */
export function GalleryEditor({
  field,
  value,
  onChange,
  errors,
  activeLanguages,
  pictures,
  disabled,
}: {
  field: GalleryField;
  value: unknown;
  onChange: (next: unknown) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  pictures: BlockPictures;
  disabled: boolean;
}) {
  type Entry = { image: ImageRef | null; alt: Translatable };
  const list = (Array.isArray(value) ? value : []) as Entry[];
  const order = useSortableOrder({ list, onChange });
  const update = (index: number, patch: Partial<Entry>) =>
    onChange(list.map((entry, position) => (position === index ? { ...entry, ...patch } : entry)));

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
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma imagem ainda.</p>
      ) : null}
      <SortableList order={order}>
        {list.map((entry, index) => {
          const label = `${field.itemLabel} ${index + 1}`;
          const id = order.ids[index] ?? `item-${index}`;
          return (
            <SortableRow
              key={id}
              id={id}
              label={label}
              disabled={disabled}
              sortable={list.length > 1}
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
                      count={list.length}
                      onStep={(direction) => order.step(index, direction)}
                      onRemove={() => order.remove(index)}
                      disabled={disabled}
                    />
                  </div>
                  <ImagePickField
                    label={`${label} — imagem`}
                    emptyText="Nenhuma imagem escolhida"
                    value={entry.image}
                    pictureUrl={urlOf(pictures, entry.image)}
                    onChange={(image, url) => {
                      if (image && url !== undefined) pictures.remember(image.versionId, url);
                      update(index, { image });
                    }}
                    disabled={disabled}
                  />
                  {errors[`${field.key}.${index}.image`] ? (
                    <p className="text-xs text-destructive">
                      {errors[`${field.key}.${index}.image`]}
                    </p>
                  ) : null}
                  <Text
                    field={{ kind: "long", max: field.altMax }}
                    id={`${field.key}-${id}-alt`}
                    path={`${field.key}.${index}.alt`}
                    label={`${label} — texto alternativo`}
                    value={entry.alt}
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
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled || list.length >= field.maxItems}
        onClick={() => onChange([...list, { image: null, alt: emptyTranslatable() }])}
      >
        <Plus aria-hidden />
        Adicionar {field.itemLabel.toLowerCase()}
      </Button>
    </fieldset>
  );
}
