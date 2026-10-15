import { type RichTextField } from "@/lib/shared/content/blocks";
import { emptyRich, type RichDoc, type RichTranslatable } from "@/lib/shared/content/richtext";
import { type Language } from "@/lib/shared/content/types";
import { useLanguageScope } from "./language-scope";
import { RichTextEditor } from "./rich-text-editor";
import { type BlockPictures } from "./block-fields-shared";

/** Formatted text: one editor for the language being edited. */
export function RichField({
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
