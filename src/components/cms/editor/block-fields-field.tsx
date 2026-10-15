import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { type FieldDef } from "@/lib/shared/content/blocks";
import { type Language } from "@/lib/shared/content/types";
import { ProductsEditor } from "@/components/cms/showcase/products-field";
import { type BlockPictures, type Content, Text } from "./block-fields-shared";
import { GalleryEditor } from "./block-fields-gallery-editor";
import { ItemsEditor } from "./block-fields-items-editor";
import { LeafEditor } from "./block-fields-leaf-editor";
import { ListEditor } from "./block-fields-list-editor";
import { RichField } from "./block-fields-rich-field";
import { SlotsEditor } from "./block-fields-slots-editor";

export function Field({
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
