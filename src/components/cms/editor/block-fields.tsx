import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";

import { SelectField } from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { translatableErrors } from "@/hooks/cms/settings/use-setting-form";
import {
  emptyLeaf,
  type BlockDef,
  type FieldDef,
  type GalleryField,
  type ImageRef,
  type ItemsField,
  type LeafField,
  type ListField,
  type RichTextField,
  type SlotsField,
  type TextField,
} from "@/lib/shared/content/blocks";
import type { Link } from "@/lib/shared/content/link";
import { listSiteMenus } from "@/lib/cms/menus/menus.functions";
import { emptyRich, type RichDoc, type RichTranslatable } from "@/lib/shared/content/richtext";
import { emptyTranslatable, type Language, type Translatable } from "@/lib/shared/content/types";

import { ImagePickField } from "@/components/cms/media/image-pick-field";
import { useLanguageScope } from "./language-scope";
import { LinkPicker } from "@/components/cms/menus/link-picker";
import { ProductsEditor } from "@/components/cms/showcase/products-field";
import { RichTextEditor } from "./rich-text-editor";
import { RowActions, SortableList, SortableRow, useSortableOrder } from "./sortable-list";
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

/** A menu of the site, chosen by name. */
export function MenuSelect({
  id,
  label,
  value,
  onChange,
  optional,
  error,
  disabled,
}: {
  id: string;
  label: string;
  value: string | null;
  onChange: (next: string | null) => void;
  optional?: boolean | undefined;
  error?: string | undefined;
  disabled?: boolean | undefined;
}) {
  const menus = useQuery({
    queryKey: ["site-menus"],
    queryFn: () => listSiteMenus(),
    staleTime: 30_000,
  });
  const list = menus.data?.ok ? menus.data.menus : [];
  return (
    <SelectField
      id={id}
      label={label}
      value={value ?? "none"}
      onValueChange={(next) => onChange(next === "none" ? null : next)}
      options={[
        ...(optional ? [{ value: "none", label: "Nenhum menu" }] : []),
        ...list.map((menu) => ({ value: menu.id, label: menu.name })),
      ]}
      placeholder={menus.isLoading ? "Carregando…" : "Escolha o menu"}
      error={error}
      disabled={disabled || menus.isLoading}
    />
  );
}

/** One simple field (a text, a link, an image, a switch, a choice or a menu) inside a group or an item. */
function LeafEditor({
  field,
  id,
  path,
  value,
  onChange,
  errors,
  activeLanguages,
  pictures,
  disabled,
}: {
  field: LeafField;
  id: string;
  path: string;
  value: unknown;
  onChange: (next: unknown) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  pictures: BlockPictures;
  disabled: boolean;
}) {
  switch (field.kind) {
    case "text":
    case "long":
      return (
        <Text
          field={field}
          id={id}
          path={path}
          label={field.label}
          value={value}
          onChange={onChange}
          errors={errors}
          activeLanguages={activeLanguages}
          disabled={disabled}
        />
      );
    case "link":
      return (
        <LinkPicker
          id={id}
          label={field.label}
          hint={field.hint}
          value={(value as Link | null | undefined) ?? null}
          onChange={onChange}
          optional={field.optional ?? false}
          activeLanguages={activeLanguages}
          error={errors[path]}
          disabled={disabled}
        />
      );
    case "image": {
      const image = (value as ImageRef | null | undefined) ?? null;
      return (
        <div className="space-y-1">
          <ImagePickField
            label={field.label}
            hint={field.hint}
            {...(field.required ? { emptyText: "Nenhuma imagem escolhida" } : {})}
            value={image}
            pictureUrl={urlOf(pictures, image)}
            onChange={(next, url) => {
              if (next && url !== undefined) pictures.remember(next.versionId, url);
              onChange(next);
            }}
            disabled={disabled}
          />
          {errors[path] ? <p className="text-xs text-destructive">{errors[path]}</p> : null}
        </div>
      );
    }
    case "toggle":
      return (
        <div className="flex min-h-11 items-center gap-3">
          <Switch
            id={id}
            checked={typeof value === "boolean" ? value : field.default}
            disabled={disabled}
            onCheckedChange={onChange}
          />
          <Label htmlFor={id} className="font-normal">
            {field.label}
          </Label>
        </div>
      );
    case "choice":
      return (
        <SelectField
          id={id}
          label={field.label}
          value={typeof value === "string" ? value : (field.options[0]?.value ?? "")}
          onValueChange={onChange}
          options={[...field.options]}
          error={errors[path]}
          disabled={disabled}
        />
      );
    case "menuRef":
      return (
        <MenuSelect
          id={id}
          label={field.label}
          value={typeof value === "string" && value ? value : null}
          onChange={onChange}
          optional={field.optional}
          error={errors[path]}
          disabled={disabled}
        />
      );
  }
}

/** Formatted text: one editor for the language being edited. */
function RichField({
  field,
  value,
  onChange,
  errors,
  activeLanguages,
  pictures,
  disabled,
}: {
  field: RichTextField;
  value: unknown;
  onChange: (next: unknown) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  pictures: BlockPictures;
  disabled: boolean;
}) {
  const scope = useLanguageScope();
  const language: Language = scope?.language ?? "pt";
  const rich: RichTranslatable = {
    ...emptyRich(),
    ...((value as RichTranslatable | undefined) ?? {}),
  };
  const error =
    errors[`${field.key}.${language}`] ?? errors[`${field.key}.pt`] ?? errors[field.key];
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground">
        {field.label}
        {field.optional ? null : (
          <span aria-hidden className="text-destructive">
            {" *"}
          </span>
        )}
      </legend>
      {field.hint ? <p className="text-xs text-muted-foreground">{field.hint}</p> : null}
      <RichTextEditor
        key={language}
        label={`${field.label} (${language})`}
        value={rich[language]}
        onChange={(doc: RichDoc) => onChange({ ...rich, [language]: doc })}
        max={field.max}
        language={language}
        activeLanguages={activeLanguages}
        pictureOf={(versionId) => pictures.urls[versionId] ?? null}
        rememberPicture={pictures.remember}
        invalid={Boolean(error)}
        disabled={disabled}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </fieldset>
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
    case "image":
    case "link":
    case "toggle":
    case "choice":
    case "menuRef":
      return (
        <LeafEditor
          field={field}
          id={field.key}
          path={field.key}
          value={value}
          onChange={onChange}
          pictures={pictures}
          {...common}
        />
      );
    case "richText":
      return (
        <RichField
          field={field}
          value={value}
          onChange={onChange}
          pictures={pictures}
          {...common}
        />
      );
    case "number":
      return (
        <div className="max-w-40 space-y-1.5">
          <Label htmlFor={field.key}>{field.label}</Label>
          <Input
            id={field.key}
            type="number"
            inputMode="numeric"
            min={field.min}
            max={field.max}
            value={typeof value === "number" ? value : field.default}
            disabled={disabled}
            onChange={(event) => onChange(Number(event.target.value))}
          />
          {errors[field.key] ? (
            <p className="text-xs text-destructive">{errors[field.key]}</p>
          ) : null}
        </div>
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
        <fieldset className="space-y-4 rounded-2xl border border-border px-4 pb-4 pt-1">
          <legend className="px-1 text-sm font-semibold text-foreground">{field.label}</legend>
          {field.fields.map((sub) => (
            <LeafEditor
              key={sub.key}
              field={sub}
              id={`${field.key}-${sub.key}`}
              path={`${field.key}.${sub.key}`}
              value={group[sub.key]}
              onChange={(next) => onChange({ ...group, [sub.key]: next })}
              pictures={pictures}
              {...common}
            />
          ))}
        </fieldset>
      );
    }
    case "products":
      return (
        <ProductsEditor
          field={field}
          value={value}
          onChange={onChange}
          error={errors[field.key]}
          disabled={disabled}
        />
      );
    case "list":
      return <ListEditor field={field} value={value} onChange={onChange} {...common} />;
    case "items":
      return (
        <ItemsEditor
          field={field}
          value={value}
          onChange={onChange}
          pictures={pictures}
          {...common}
        />
      );
  }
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

function ItemsEditor({
  field,
  value,
  onChange,
  errors,
  activeLanguages,
  pictures,
  disabled,
}: {
  field: ItemsField;
  value: unknown;
  onChange: (next: unknown) => void;
  errors: Record<string, string>;
  activeLanguages: Language[];
  pictures: BlockPictures;
  disabled: boolean;
}) {
  const list = (Array.isArray(value) ? value : []) as Content[];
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
                  {field.fields.map((sub) => (
                    <LeafEditor
                      key={sub.key}
                      field={sub}
                      id={`${field.key}-${id}-${sub.key}`}
                      path={`${field.key}.${index}.${sub.key}`}
                      value={item[sub.key]}
                      onChange={(next) =>
                        onChange(
                          list.map((entry, position) =>
                            position === index ? { ...entry, [sub.key]: next } : entry,
                          ),
                        )
                      }
                      pictures={pictures}
                      errors={errors}
                      activeLanguages={activeLanguages}
                      disabled={disabled}
                    />
                  ))}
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
          onClick={() =>
            onChange([
              ...list,
              Object.fromEntries(field.fields.map((sub) => [sub.key, emptyLeaf(sub)])),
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
