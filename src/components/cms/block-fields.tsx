import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { SelectField } from "@/components/admin/form-fields";
import { Button } from "@/components/ui/button";
import { translatableErrors } from "@/hooks/use-setting-form";
import type {
  BlockDef,
  FieldDef,
  GalleryField,
  ImageRef,
  ItemsField,
  ListField,
  SlotsField,
  TextField,
} from "@/lib/site/blocks";
import { emptyTranslatable, type Language, type Translatable } from "@/lib/site/types";

import { ImagePickField } from "./image-pick-field";
import { TranslatableField } from "./translatable-field";

/** Thumbnails of the library images in the content, and how to remember a new one. */
export type BlockPictures = {
  urls: Record<string, string | null>;
  /** Still fetching thumbnails: an address not in `urls` yet is on its way. */
  loading?: boolean;
  remember: (versionId: string, url: string | null) => void;
};

type Content = Record<string, unknown>;

/** Thumbnail address of an image: undefined while it is being fetched, null when there is none. */
const urlOf = (pictures: BlockPictures, image: ImageRef | null | undefined) =>
  image ? (pictures.urls[image.versionId] ?? (pictures.loading ? undefined : null)) : null;

const asTranslatable = (value: unknown): Translatable =>
  (value as Translatable | undefined) ?? emptyTranslatable();

const swap = <T,>(list: T[], index: number, direction: -1 | 1) => {
  const next = [...list];
  const target = index + direction;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target] as T, next[index] as T];
  return next;
};

/**
 * The form fields of a block, from its definition (src/lib/site/blocks.ts): one translatable field
 * per text, grouped fields, and lists whose entries can be added, removed and moved (unless their
 * number is fixed by the design of the section).
 */
export function BlockFields({
  def,
  value,
  onChange,
  errors,
  activeLanguages,
  pictures,
  disabled,
}: {
  def: BlockDef;
  value: Content;
  onChange: (next: Content) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  pictures: BlockPictures;
  disabled: boolean;
}) {
  const set = (key: string, next: unknown) => onChange({ ...value, [key]: next });

  return (
    <div className="space-y-8">
      {def.fields.map((field) => (
        <Field
          key={field.key}
          field={field}
          value={value[field.key]}
          onChange={(next) => set(field.key, next)}
          errors={errors}
          activeLanguages={activeLanguages}
          pictures={pictures}
          disabled={disabled}
        />
      ))}
    </div>
  );
}

function Text({
  field,
  id,
  path,
  label,
  value,
  onChange,
  errors,
  activeLanguages,
  disabled,
}: {
  field: Pick<TextField, "kind" | "max" | "hint" | "optional">;
  id: string;
  path: string;
  label: string;
  value: unknown;
  onChange: (next: Translatable) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  disabled: boolean;
}) {
  const current = asTranslatable(value);
  return (
    <TranslatableField
      id={id}
      label={label}
      required={!field.optional}
      maxLength={field.max}
      {...(field.kind === "long" ? { rows: 3 } : {})}
      {...(field.hint ? { hint: field.hint } : {})}
      value={current}
      onChange={(lang, text) => onChange({ ...current, [lang]: text })}
      activeLanguages={activeLanguages}
      errors={translatableErrors(errors, path)}
      disabled={disabled}
    />
  );
}

function Field({
  field,
  value,
  onChange,
  errors,
  activeLanguages,
  pictures,
  disabled,
}: {
  field: FieldDef;
  value: unknown;
  onChange: (next: unknown) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  pictures: BlockPictures;
  disabled: boolean;
}) {
  const common = { errors, activeLanguages, disabled };
  switch (field.kind) {
    case "image": {
      const image = (value as ImageRef | null | undefined) ?? null;
      return (
        <div className="space-y-1">
          <ImagePickField
            label={field.label}
            hint={field.hint}
            {...(field.required ? { clearable: false, emptyText: "Nenhuma imagem escolhida" } : {})}
            value={image}
            pictureUrl={urlOf(pictures, image)}
            onChange={(next, url) => {
              if (next && url !== undefined) pictures.remember(next.versionId, url);
              onChange(next);
            }}
            disabled={disabled}
          />
          {errors[field.key] ? (
            <p className="text-xs text-destructive">{errors[field.key]}</p>
          ) : null}
        </div>
      );
    }
    case "choice":
      return (
        <SelectField
          id={field.key}
          label={field.label}
          value={typeof value === "string" ? value : (field.options[0]?.value ?? "")}
          onValueChange={onChange}
          options={[...field.options]}
          error={errors[field.key]}
          disabled={disabled}
        />
      );
    case "gallery":
      return (
        <GalleryEditor
          field={field}
          value={value}
          onChange={onChange}
          pictures={pictures}
          {...common}
        />
      );
    case "slots":
      return (
        <SlotsEditor
          field={field}
          value={value}
          onChange={onChange}
          pictures={pictures}
          {...common}
        />
      );
    case "text":
    case "long":
      return (
        <Text
          field={field}
          id={field.key}
          path={field.key}
          label={field.label}
          value={value}
          onChange={onChange}
          {...common}
        />
      );
    case "group": {
      const group = (value ?? {}) as Content;
      return (
        <fieldset className="space-y-6 rounded-2xl border border-border p-4">
          <legend className="px-1 text-sm font-semibold text-foreground">{field.label}</legend>
          {field.fields.map((sub) => (
            <Text
              key={sub.key}
              field={sub}
              id={`${field.key}-${sub.key}`}
              path={`${field.key}.${sub.key}`}
              label={sub.label}
              value={group[sub.key]}
              onChange={(next) => onChange({ ...group, [sub.key]: next })}
              {...common}
            />
          ))}
        </fieldset>
      );
    }
    case "list":
      return <ListEditor field={field} value={value} onChange={onChange} {...common} />;
    case "items":
      return <ItemsEditor field={field} value={value} onChange={onChange} {...common} />;
  }
}

function EntryActions({
  label,
  index,
  count,
  fixed,
  min,
  onMove,
  onRemove,
  disabled,
}: {
  label: string;
  index: number;
  count: number;
  fixed: boolean;
  min: number;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  disabled: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Subir ${label}`}
        disabled={disabled || index === 0}
        onClick={() => onMove(-1)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Descer ${label}`}
        disabled={disabled || index === count - 1}
        onClick={() => onMove(1)}
      >
        <ArrowDown aria-hidden />
      </Button>
      {!fixed ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remover ${label}`}
          disabled={disabled || count <= min}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}

function ListEditor({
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
  return (
    <fieldset className="space-y-4 rounded-2xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold text-foreground">{field.label}</legend>
      {field.hint ? <p className="text-xs text-muted-foreground">{field.hint}</p> : null}
      {list.map((item, index) => {
        const label = `${field.itemLabel} ${index + 1}`;
        return (
          <div key={index} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">{label}</span>
              <EntryActions
                label={label}
                index={index}
                count={list.length}
                fixed={fixed}
                min={field.min}
                onMove={(direction) => onChange(swap(list, index, direction))}
                onRemove={() => onChange(list.filter((_, position) => position !== index))}
                disabled={disabled}
              />
            </div>
            <Text
              field={{ kind: field.itemKind, max: field.max }}
              id={`${field.key}-${index}`}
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
          </div>
        );
      })}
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

function ItemsEditor({
  field,
  value,
  onChange,
  errors,
  activeLanguages,
  disabled,
}: {
  field: ItemsField;
  value: unknown;
  onChange: (next: unknown) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  disabled: boolean;
}) {
  const list = (Array.isArray(value) ? value : []) as Content[];
  const fixed = field.min === field.maxItems;
  return (
    <fieldset className="space-y-4 rounded-2xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold text-foreground">{field.label}</legend>
      {field.hint ? <p className="text-xs text-muted-foreground">{field.hint}</p> : null}
      {list.map((item, index) => {
        const label = `${field.itemLabel} ${index + 1}`;
        return (
          <div key={index} className="space-y-4 rounded-xl bg-areia-clara p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">{label}</span>
              <EntryActions
                label={label}
                index={index}
                count={list.length}
                fixed={fixed}
                min={field.min}
                onMove={(direction) => onChange(swap(list, index, direction))}
                onRemove={() => onChange(list.filter((_, position) => position !== index))}
                disabled={disabled}
              />
            </div>
            {field.fields.map((sub) => (
              <Text
                key={sub.key}
                field={sub}
                id={`${field.key}-${index}-${sub.key}`}
                path={`${field.key}.${index}.${sub.key}`}
                label={sub.label}
                value={item[sub.key]}
                onChange={(next) =>
                  onChange(
                    list.map((entry, position) =>
                      position === index ? { ...entry, [sub.key]: next } : entry,
                    ),
                  )
                }
                errors={errors}
                activeLanguages={activeLanguages}
                disabled={disabled}
              />
            ))}
          </div>
        );
      })}
      {errors[field.key] ? <p className="text-xs text-destructive">{errors[field.key]}</p> : null}
      {!fixed ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || list.length >= field.maxItems}
          onClick={() =>
            onChange([
              ...list,
              Object.fromEntries(field.fields.map((sub) => [sub.key, emptyTranslatable()])),
            ])
          }
        >
          <Plus aria-hidden />
          Adicionar {field.itemLabel.toLowerCase()}
        </Button>
      ) : null}
    </fieldset>
  );
}

function SlotsEditor({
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
  const update = (index: number, patch: Partial<Slot>) =>
    onChange(slots.map((slot, position) => (position === index ? { ...slot, ...patch } : slot)));

  return (
    <fieldset className="space-y-4 rounded-2xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold text-foreground">{field.label}</legend>
      {field.hint ? <p className="text-xs text-muted-foreground">{field.hint}</p> : null}
      {slots.map((slot, index) => {
        const label = `${field.itemLabel} ${index + 1}`;
        return (
          <div key={index} className="space-y-3 rounded-xl bg-areia-clara p-3">
            <ImagePickField
              label={label}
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
              id={`${field.key}-${index}-alt`}
              path={`${field.key}.${index}.alt`}
              label={`${label} — texto alternativo`}
              value={slot.alt}
              onChange={(alt) => update(index, { alt })}
              errors={errors}
              activeLanguages={activeLanguages}
              disabled={disabled}
            />
          </div>
        );
      })}
      {errors[field.key] ? <p className="text-xs text-destructive">{errors[field.key]}</p> : null}
    </fieldset>
  );
}

/** Images that can be added, removed and moved, each with its alternative text. */
function GalleryEditor({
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
  const update = (index: number, patch: Partial<Entry>) =>
    onChange(list.map((entry, position) => (position === index ? { ...entry, ...patch } : entry)));

  return (
    <fieldset className="space-y-4 rounded-2xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold text-foreground">{field.label}</legend>
      {field.hint ? <p className="text-xs text-muted-foreground">{field.hint}</p> : null}
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma imagem ainda.</p>
      ) : null}
      {list.map((entry, index) => {
        const label = `${field.itemLabel} ${index + 1}`;
        return (
          <div key={index} className="space-y-3 rounded-xl bg-areia-clara p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">{label}</span>
              <EntryActions
                label={label}
                index={index}
                count={list.length}
                fixed={false}
                min={0}
                onMove={(direction) => onChange(swap(list, index, direction))}
                onRemove={() => onChange(list.filter((_, position) => position !== index))}
                disabled={disabled}
              />
            </div>
            <ImagePickField
              label={`${label} — imagem`}
              clearable={false}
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
              <p className="text-xs text-destructive">{errors[`${field.key}.${index}.image`]}</p>
            ) : null}
            <Text
              field={{ kind: "long", max: field.altMax }}
              id={`${field.key}-${index}-alt`}
              path={`${field.key}.${index}.alt`}
              label={`${label} — texto alternativo`}
              value={entry.alt}
              onChange={(alt) => update(index, { alt })}
              errors={errors}
              activeLanguages={activeLanguages}
              disabled={disabled}
            />
          </div>
        );
      })}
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
