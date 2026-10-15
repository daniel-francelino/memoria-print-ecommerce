import { SelectField } from "@/components/shared/admin/form-fields";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { type ImageRef, type LeafField } from "@/lib/shared/content/blocks";
import type { Link } from "@/lib/shared/content/link";
import { type Language } from "@/lib/shared/content/types";
import { ImagePickField } from "@/components/cms/media/image-pick-field";
import { LinkPicker } from "@/components/cms/menus/link-picker";
import { type BlockPictures, Text, urlOf } from "./block-fields-shared";
import { MenuSelect } from "./block-fields-menu-select";

/** One simple field (a text, a link, an image, a switch, a choice or a menu) inside a group or an item. */
export function LeafEditor({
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
