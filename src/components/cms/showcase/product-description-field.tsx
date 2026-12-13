import { FieldGroup } from "@/components/shared/admin/field-group";
import { RichTextEditor } from "@/components/cms/editor/rich-text-editor";
import { useLanguageScope } from "@/hooks/cms/editor/use-language-scope";
import { PRODUCT_DESCRIPTION_MAX } from "@/lib/shared/content/product-description";
import { emptyRich, type RichDoc, type RichTranslatable } from "@/lib/shared/content/richtext";
import type { Language } from "@/lib/shared/content/types";

const LABEL = "Descrição";
const HINT =
  "Aparece sob o título na página do print, esteja ele disponível ou não. Sem texto num idioma, usa o português.";

const noPicture = () => null;
const noop = () => undefined;

export function ProductDescriptionField({
  value,
  onChange,
  activeLanguages,
  errors,
  disabled,
}: {
  value: RichTranslatable;
  onChange: (next: RichTranslatable) => void;
  activeLanguages: Language[];
  errors: Record<string, string>;
  disabled: boolean;
}) {
  const scope = useLanguageScope();
  const language: Language = scope?.language ?? "pt";
  const rich: RichTranslatable = { ...emptyRich(), ...value };
  const error = errors[`description.${language}`] ?? errors["description"];
  return (
    <FieldGroup gap="sm" legend={LABEL} tip={{ label: `Sobre: ${LABEL}`, content: HINT }}>
      <RichTextEditor
        key={language}
        label={`${LABEL} (${language})`}
        value={rich[language]}
        onChange={(doc: RichDoc) => onChange({ ...rich, [language]: doc })}
        max={PRODUCT_DESCRIPTION_MAX}
        language={language}
        activeLanguages={activeLanguages}
        pictureOf={noPicture}
        rememberPicture={noop}
        images={false}
        invalid={Boolean(error)}
        disabled={disabled}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </FieldGroup>
  );
}
