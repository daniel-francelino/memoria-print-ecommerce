import { translatableErrors } from "@/hooks/cms/settings/use-setting-form";
import type { TextField } from "@/lib/shared/content/blocks";
import type { Language, Translatable } from "@/lib/shared/content/types";
import { TranslatableField } from "./translatable-field";
import { asTranslatable } from "@/lib/cms/editor/block-fields";

export type Content = Record<string, unknown>;

export function Text({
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
