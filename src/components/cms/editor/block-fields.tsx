import type { BlockDef } from "@/lib/shared/content/blocks";
import type { Language } from "@/lib/shared/content/types";
import type { Content } from "./block-fields-shared";
import { Field } from "./block-fields-field";
import type { BlockPictures } from "@/lib/cms/editor/block-fields";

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

export type { BlockPictures } from "@/lib/cms/editor/block-fields";
export { MenuSelect } from "./block-fields-menu-select";
