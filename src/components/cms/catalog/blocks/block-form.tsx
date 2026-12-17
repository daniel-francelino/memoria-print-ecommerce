import { Save, Trash2, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { TextAreaField, TextField } from "@/components/shared/admin/form-fields";
import { SectionCard } from "@/components/shared/admin/section-card";
import { RichTextEditor } from "@/components/cms/editor/rich-text-editor";
import { ImagePickField } from "@/components/cms/media/image-pick-field";
import { ComparisonFields } from "@/components/cms/catalog/blocks/comparison-fields";
import { Button } from "@/components/shared/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { useBlockPictures } from "@/hooks/cms/content-blocks/use-block-pictures";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import { saveContentBlock } from "@/lib/cms/content-blocks/content-blocks.functions";
import {
  ALT_MAX,
  BODY_MAX,
  NAME_MAX,
  TITLE_MAX,
  blockImageIds,
  emptyComparison,
  kindHints,
  kindLabels,
  readComparison,
  readRich,
  saveContentBlockSchema,
  type ComparisonBody,
  type ContentBlock,
  type ContentBlockKind,
} from "@/lib/cms/content-blocks/content-blocks";
import { urlOf } from "@/lib/cms/editor/block-fields";
import { focusFirstInvalid } from "@/lib/shared/forms";
import { LANGUAGE_LABELS } from "@/lib/shared/language";
import { emptyRich, type RichDoc, type RichTranslatable } from "@/lib/shared/content/richtext";
import {
  SUPPORTED_LANGUAGES,
  emptyTranslatable,
  type Language,
  type Translatable,
} from "@/lib/shared/content/types";

type FormState = {
  name: string;
  title: Translatable;
  rich: RichTranslatable;
  comparison: ComparisonBody;
  imageVersionId: string | null;
  imageAlt: Translatable;
};

const initialState = (block: ContentBlock | null): FormState => ({
  name: block?.name ?? "",
  title: block?.title ?? emptyTranslatable(),
  rich: block && block.kind !== "comparison" ? readRich(block.body) : emptyRich(),
  comparison: block?.kind === "comparison" ? readComparison(block.body) : emptyComparison(),
  imageVersionId: block?.imageVersionId ?? null,
  imageAlt: block?.imageAlt ?? emptyTranslatable(),
});

const HAS_TITLE: ContentBlockKind[] = ["learn_more", "comparison"];

export function BlockForm({
  kind,
  block,
  onSaved,
  onCancel,
  onRequestDelete,
}: {
  kind: ContentBlockKind;
  block: ContentBlock | null;
  onSaved: (id: string) => Promise<void>;
  onCancel: () => void;
  onRequestDelete: (block: ContentBlock) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { busy, run } = useServerAction();
  const [state, setState] = useState<FormState>(() => initialState(block));
  const [baseline, setBaseline] = useState(() => JSON.stringify(initialState(block)));
  const [blockId, setBlockId] = useState<string | null>(block?.id ?? null);
  const [version, setVersion] = useState(block?.version ?? 0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [language, setLanguage] = useState<Language>("pt");
  const [initialIds] = useState(() =>
    block ? blockImageIds(block.imageVersionId, block.body, block.kind) : [],
  );
  const pictures = useBlockPictures(initialIds);

  const dirty = JSON.stringify(state) !== baseline;
  const confirmDiscard = useUnsavedChanges(dirty);

  const patch = (next: Partial<FormState>) => setState((current) => ({ ...current, ...next }));

  const payload = () => ({
    id: blockId,
    kind,
    name: state.name,
    version,
    imageAlt: state.imageAlt,
    title: HAS_TITLE.includes(kind) ? state.title : null,
    imageVersionId: kind === "size_guide" ? state.imageVersionId : null,
    body: kind === "comparison" ? state.comparison : state.rich,
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setErrors({});
    const parsed = saveContentBlockSchema.safeParse(payload());
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[issue.path.join(".")] ??= issue.message;
      setErrors(next);
      const withError = SUPPORTED_LANGUAGES.find((lang) =>
        Object.keys(next).some((path) => path.split(".").includes(lang)),
      );
      if (withError) setLanguage(withError);
      toast.error("Revise os campos destacados.");
      focusFirstInvalid(formRef.current);
      return;
    }
    let savedId = blockId;
    await run(
      async () => {
        const result = await saveContentBlock({ data: parsed.data });
        if (result.ok) {
          savedId = result.id;
          setBlockId(result.id);
          setVersion(result.version);
          setBaseline(JSON.stringify(state));
        }
        return result;
      },
      {
        success: "Bloco salvo.",
        after: async () => {
          if (savedId) await onSaved(savedId);
        },
      },
    );
  }

  const rich = state.rich;
  const richMax = kind === "comparison" ? 0 : BODY_MAX[kind];

  async function cancel() {
    if (await confirmDiscard()) onCancel();
  }

  const languageError = (lang: Language) =>
    Object.keys(errors).some((path) => path.split(".").includes(lang));

  return (
    <form ref={formRef} onSubmit={(event) => void submit(event)} noValidate className="space-y-5">
      <SectionCard
        title={block ? `Editar: ${kindLabels[kind]}` : `Novo bloco: ${kindLabels[kind]}`}
      >
        <p className="text-sm text-muted-foreground">{kindHints[kind]}</p>
        <TextField
          id="block-name"
          label="Nome interno"
          required
          tip={{
            label: "Sobre o nome interno",
            content: "Só a equipe vê este nome. Serve para escolher o bloco nas categorias.",
          }}
          value={state.name}
          maxLength={NAME_MAX}
          counter
          disabled={busy}
          error={errors["name"]}
          onValueChange={(name) => patch({ name })}
        />
      </SectionCard>

      <SectionCard>
        <Tabs value={language} onValueChange={(next) => setLanguage(next as Language)}>
          <TabsList className="h-auto flex-wrap" aria-label="Idioma do conteúdo">
            {SUPPORTED_LANGUAGES.map((lang) => (
              <TabsTrigger key={lang} value={lang} className="gap-2">
                {LANGUAGE_LABELS[lang]}
                {languageError(lang) ? (
                  <span className="text-destructive" aria-label="com erro">
                    !
                  </span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
          {SUPPORTED_LANGUAGES.map((lang) => (
            <TabsContent key={lang} value={lang} className="mt-4 space-y-5">
              {lang !== "pt" ? (
                <p className="text-xs text-muted-foreground">
                  Campo vazio neste idioma usa o texto em português.
                </p>
              ) : null}
              {HAS_TITLE.includes(kind) ? (
                <TextField
                  id={`block-title-${lang}`}
                  label="Título"
                  required={lang === "pt"}
                  value={state.title[lang]}
                  maxLength={TITLE_MAX}
                  counter
                  disabled={busy}
                  error={errors[`title.${lang}`]}
                  onValueChange={(text) => patch({ title: { ...state.title, [lang]: text } })}
                />
              ) : null}
              {kind === "comparison" ? (
                <ComparisonFields
                  value={state.comparison}
                  onChange={(comparison) => patch({ comparison })}
                  language={lang}
                  pictures={pictures}
                  errors={errors}
                  disabled={busy}
                />
              ) : (
                <>
                  {kind === "size_guide" ? (
                    <FieldGroup legend="Imagem" gap="sm">
                      <ImagePickField
                        label="Imagem do guia"
                        hint="É a mesma imagem em todos os idiomas."
                        value={state.imageVersionId ? { versionId: state.imageVersionId } : null}
                        pictureUrl={urlOf(
                          pictures,
                          state.imageVersionId ? { versionId: state.imageVersionId } : null,
                        )}
                        emptyText="Sem imagem. Escreva um texto abaixo ou escolha uma imagem."
                        disabled={busy}
                        onChange={(image, thumbUrl) => {
                          if (image) pictures.remember(image.versionId, thumbUrl ?? null);
                          patch({ imageVersionId: image?.versionId ?? null });
                        }}
                      />
                      {state.imageVersionId ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => patch({ imageVersionId: null })}
                        >
                          Remover imagem
                        </Button>
                      ) : null}
                      {errors["imageVersionId"] ? (
                        <p className="text-xs text-destructive">{errors["imageVersionId"]}</p>
                      ) : null}
                      <TextAreaField
                        id={`block-alt-${lang}`}
                        label="Texto alternativo da imagem"
                        value={state.imageAlt[lang]}
                        maxLength={ALT_MAX}
                        rows={2}
                        disabled={busy}
                        error={errors[`imageAlt.${lang}`]}
                        onValueChange={(text) =>
                          patch({ imageAlt: { ...state.imageAlt, [lang]: text } })
                        }
                      />
                    </FieldGroup>
                  ) : null}
                  <FieldGroup
                    legend={kind === "size_guide" ? "Texto (opcional)" : "Texto"}
                    gap="sm"
                  >
                    <RichTextEditor
                      key={`${kind}-${lang}`}
                      label={`Texto (${lang})`}
                      value={rich[lang]}
                      onChange={(doc: RichDoc) =>
                        setState((current) => ({
                          ...current,
                          rich: { ...current.rich, [lang]: doc },
                        }))
                      }
                      max={richMax}
                      language={lang}
                      activeLanguages={[...SUPPORTED_LANGUAGES]}
                      pictureOf={(versionId) => pictures.urls[versionId] ?? null}
                      rememberPicture={pictures.remember}
                      images
                      imageText={kind === "learn_more"}
                      invalid={Boolean(errors[`body.${lang}`])}
                      disabled={busy}
                    />
                    {errors[`body.${lang}`] ? (
                      <p className="text-xs text-destructive">{errors[`body.${lang}`]}</p>
                    ) : null}
                  </FieldGroup>
                </>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </SectionCard>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {block ? (
            <Button
              type="button"
              variant="outline"
              className="text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() => onRequestDelete(block)}
            >
              <Trash2 aria-hidden />
              Excluir
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void cancel()}>
            <X aria-hidden />
            {dirty ? "Cancelar" : "Voltar"}
          </Button>
          <Button type="submit" loading={busy} disabled={!dirty && Boolean(blockId)}>
            <Save aria-hidden />
            Salvar
          </Button>
        </div>
      </div>
    </form>
  );
}
