import { ImagePlus, Trash2 } from "lucide-react";
import { useState } from "react";

import { Field } from "@/components/admin/auth-shell";
import { InfoTip } from "@/components/admin/info-tip";
import { MediaPicker } from "@/components/media/media-picker";
import { MediaThumb } from "@/components/media/media-thumb";
import { Button } from "@/components/ui/button";
import type { SingleImageDraft } from "@/hooks/use-single-image";
import type { SingleImage } from "@/lib/media/types";

/**
 * One image inside a form: choose from the library, replace, remove, alternative text. Edits stay
 * in the draft until the form is saved. `fallback` is shown, labelled, while there is no image.
 */
export function SingleImageField({
  draft,
  title,
  tip,
  fallback,
  canEdit,
  canPick,
  disabled,
}: {
  draft: SingleImageDraft;
  title: string;
  tip?: string | undefined;
  /** Image used instead while there is none (e.g. the product's main image). */
  fallback?: SingleImage | null | undefined;
  canEdit: boolean;
  /** The user may open the library (`media.view`). */
  canPick: boolean;
  disabled?: boolean | undefined;
}) {
  const [picking, setPicking] = useState(false);
  const locked = !canEdit || disabled;
  const { hasImage } = draft;

  return (
    <section aria-labelledby="single-image" className="space-y-3">
      <h2
        id="single-image"
        className="flex items-center gap-1.5 font-display text-xl text-foreground"
      >
        {title}
        {tip ? <InfoTip label={`Sobre ${title.toLowerCase()}`}>{tip}</InfoTip> : null}
      </h2>

      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="w-full shrink-0 sm:w-48">
          <MediaThumb
            url={draft.url ?? (hasImage ? null : (fallback?.displayUrl ?? null))}
            alt={draft.alt || (hasImage ? "" : "Sem imagem")}
            fit="contain"
            className="aspect-square w-full rounded-lg border border-border"
          />
          {!hasImage && fallback ? (
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              Imagem do produto
              <InfoTip label="Sem imagem própria">
                Sem imagem própria: mostra-se a imagem principal do produto.
              </InfoTip>
            </p>
          ) : null}
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          {hasImage ? (
            <Field
              id="single-image-alt"
              label="Texto alternativo"
              hint="Descreve a imagem para quem não a vê. Obrigatório antes de publicar no site."
              value={draft.alt}
              maxLength={200}
              disabled={locked}
              onChange={(event) => draft.setAlt(event.target.value)}
            />
          ) : null}

          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              {canPick ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={locked}
                  onClick={() => setPicking(true)}
                >
                  <ImagePlus aria-hidden="true" />
                  {hasImage ? "Substituir imagem" : "Escolher imagem"}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  O seu perfil não inclui a biblioteca multimédia.
                </p>
              )}
              {hasImage ? (
                <Button type="button" variant="outline" disabled={locked} onClick={draft.remove}>
                  <Trash2 aria-hidden="true" />
                  Retirar
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <MediaPicker
        open={picking}
        onOpenChange={setPicking}
        max={1}
        title={title}
        onConfirm={(items) => draft.pick(items[0] ?? null)}
      />
    </section>
  );
}
