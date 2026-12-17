import { Plus, Trash2 } from "lucide-react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { TextField } from "@/components/shared/admin/form-fields";
import { RichTextEditor } from "@/components/cms/editor/rich-text-editor";
import { ImagePickField } from "@/components/cms/media/image-pick-field";
import { Button } from "@/components/shared/ui/button";
import { urlOf, type BlockPictures } from "@/lib/cms/editor/block-fields";
import {
  BULLETS_MAX,
  COMPARISON_MAX_COLUMNS,
  COMPARISON_MIN_COLUMNS,
  HEADING_MAX,
  NOTE_MAX,
  SUBTITLE_MAX,
  addComparisonColumn,
  removeComparisonColumn,
  type ComparisonBody,
  type ComparisonColumn,
} from "@/lib/cms/content-blocks/content-blocks";
import { SUPPORTED_LANGUAGES, type Language } from "@/lib/shared/content/types";

export function ComparisonFields({
  value,
  onChange,
  language,
  pictures,
  errors,
  disabled,
}: {
  value: ComparisonBody;
  onChange: (next: ComparisonBody) => void;
  language: Language;
  pictures: BlockPictures;
  errors: Record<string, string>;
  disabled: boolean;
}) {
  const lang = value[language];
  const count = value.pt.columns.length;

  function patchColumn(index: number, patch: Partial<ComparisonColumn>) {
    onChange({
      ...value,
      [language]: {
        ...lang,
        columns: lang.columns.map((column, at) =>
          at === index ? { ...column, ...patch } : column,
        ),
      },
    });
  }

  return (
    <div className="space-y-4">
      <TextField
        id={`comparison-subtitle-${language}`}
        label="Subtítulo"
        value={lang.subtitle}
        maxLength={SUBTITLE_MAX}
        counter
        disabled={disabled}
        error={errors[`body.${language}.subtitle`]}
        onValueChange={(subtitle) => onChange({ ...value, [language]: { ...lang, subtitle } })}
      />
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {lang.columns.map((column, index) => (
          <FieldGroup
            key={index}
            variant="boxed"
            legend={`Coluna ${index + 1}`}
            disabled={disabled}
          >
            <TextField
              id={`comparison-heading-${language}-${index}`}
              label="Título da coluna"
              required={language === "pt"}
              value={column.heading}
              maxLength={HEADING_MAX}
              disabled={disabled}
              error={errors[`body.${language}.columns.${index}.heading`]}
              onValueChange={(heading) => patchColumn(index, { heading })}
            />
            <ImagePickField
              label="Imagem da coluna"
              value={column.image_version_id ? { versionId: column.image_version_id } : null}
              pictureUrl={urlOf(
                pictures,
                column.image_version_id ? { versionId: column.image_version_id } : null,
              )}
              emptyText="Sem imagem."
              disabled={disabled}
              onChange={(image, thumbUrl) => {
                if (image) pictures.remember(image.versionId, thumbUrl ?? null);
                patchColumn(index, { image_version_id: image?.versionId ?? null });
              }}
            />
            {column.image_version_id ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={() => patchColumn(index, { image_version_id: null })}
              >
                Remover imagem
              </Button>
            ) : null}
            <RichTextEditor
              key={`${language}-${index}-${count}`}
              label={`Tópicos da coluna ${index + 1} (${language})`}
              value={column.bullets}
              onChange={(bullets) => patchColumn(index, { bullets })}
              max={BULLETS_MAX}
              language={language}
              activeLanguages={[...SUPPORTED_LANGUAGES]}
              pictureOf={() => null}
              rememberPicture={pictures.remember}
              images={false}
              placeholder="Um tópico por linha, em lista."
              invalid={Boolean(errors[`body.${language}.columns.${index}.bullets`])}
              disabled={disabled}
            />
            <TextField
              id={`comparison-note-${language}-${index}`}
              label="Nota"
              value={column.note}
              maxLength={NOTE_MAX}
              counter
              disabled={disabled}
              error={errors[`body.${language}.columns.${index}.note`]}
              onValueChange={(note) => patchColumn(index, { note })}
            />
            {count > COMPARISON_MIN_COLUMNS ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => onChange(removeComparisonColumn(value, index))}
              >
                <Trash2 aria-hidden />
                Remover coluna (todos os idiomas)
              </Button>
            ) : null}
          </FieldGroup>
        ))}
      </div>
      {count < COMPARISON_MAX_COLUMNS ? (
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => onChange(addComparisonColumn(value))}
        >
          <Plus aria-hidden />
          Adicionar coluna (todos os idiomas)
        </Button>
      ) : null}
    </div>
  );
}
