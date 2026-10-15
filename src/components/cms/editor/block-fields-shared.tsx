import { translatableErrors } from "@/hooks/cms/settings/use-setting-form";
import { type ImageRef, type TextField } from "@/lib/shared/content/blocks";
import { emptyTranslatable, type Language, type Translatable } from "@/lib/shared/content/types";
import { TranslatableField } from "./translatable-field";

/** Thumbnails of the library images in the content, and how to remember a new one. */
export type BlockPictures = {
  urls: Record<string, string | null>;
  /** Still fetching thumbnails: an address not in `urls` yet is on its way. */
  loading?: boolean;
  remember: (versionId: string, url: string | null) => void;
};

export type Content = Record<string, unknown>;

/** Thumbnail address of an image: undefined while it is being fetched, null when there is none. */
export const urlOf = (pictures: BlockPictures, image: ImageRef | null | undefined) =>
  image ? (pictures.urls[image.versionId] ?? (pictures.loading ? undefined : null)) : null;

export const asTranslatable = (value: unknown): Translatable =>
  (value as Translatable | undefined) ?? emptyTranslatable();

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
