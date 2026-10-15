import { useRouter } from "@tanstack/react-router";
import { ImageIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/shared/admin/auth-shell";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { useUnsavedChanges } from "@/hooks/shared/use-unsaved-changes";
import type { MediaItem, SingleImage } from "@/lib/shared/media/types";

import { MediaPicker } from "./media-picker";
import { MediaThumb } from "./media-thumb";

type Outcome = { ok: true } | { ok: false; message: string };

/**
 * A place that holds one image (collection cover, variation image): choose from the library,
 * set the alternative text, save or remove. `fallback` is shown, labelled, while there is none.
 */
export function ImageSlot({
  title,
  description,
  image,
  fallback,
  canEdit,
  canPick,
  onSave,
  variant = "default",
}: {
  title: string;
  description: string;
  image: SingleImage | null;
  /** Image used instead while this place has none (e.g. the product's main image). */
  fallback?: SingleImage | null;
  canEdit: boolean;
  /** The user may open the library (`media.view`). */
  canPick: boolean;
  onSave: (versionId: string | null, alt: string) => Promise<Outcome>;
  variant?: "default" | "cover";
}) {
  const router = useRouter();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<MediaItem | null>(null);
  const [removed, setRemoved] = useState(false);
  const [alt, setAlt] = useState(image?.alt ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shownUrl = removed ? null : (picked?.version?.displayUrl ?? image?.displayUrl ?? null);
  const hasImage = !removed && (picked !== null || image !== null);
  const dirty = picked !== null || removed || (image !== null && alt !== image.alt);
  useUnsavedChanges(dirty);

  async function save() {
    setError(null);
    setBusy(true);
    const versionId = removed ? null : (picked?.version?.id ?? image?.versionId ?? null);
    const result = await onSave(versionId, versionId ? alt : "");
    setBusy(false);

    if (!result.ok) {
      setError(result.message);
      return;
    }
    toast.success(versionId ? "Imagem salva." : "Imagem removida.");
    setPicked(null);
    setRemoved(false);
    await router.invalidate();
  }

  return (
    <section
      aria-labelledby={`slot-${title}`}
      className={
        variant === "cover"
          ? "relative overflow-hidden rounded-2xl border border-border bg-card"
          : "space-y-3 rounded-2xl border border-border bg-card p-5"
      }
    >
      {variant === "default" ? (
        <div>
          <h2
            id={`slot-${title}`}
            className="flex items-center gap-2 font-display text-xl text-foreground"
          >
            <ImageIcon className="size-5 text-muted-foreground" aria-hidden="true" />
            {title}
          </h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      ) : (
        <h2 id={`slot-${title}`} className="sr-only">
          {title}
        </h2>
      )}

      <div className={variant === "cover" ? "relative" : "flex flex-col gap-4 sm:flex-row"}>
        <div className={variant === "cover" ? "w-full" : "w-full shrink-0 sm:w-48"}>
          <MediaThumb
            url={shownUrl ?? (hasImage ? null : (fallback?.displayUrl ?? null))}
            alt={alt || (hasImage ? "" : "Sem imagem")}
            fit={variant === "cover" ? "cover" : "contain"}
            className={
              variant === "cover"
                ? "aspect-[3/1] w-full"
                : "aspect-square w-full rounded-lg border border-border"
            }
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

        <div
          className={
            variant === "cover"
              ? "absolute right-3 top-3 flex max-w-[calc(100%-1.5rem)] flex-wrap gap-2 rounded-xl bg-card/95 p-2 shadow-sm"
              : "min-w-0 flex-1 space-y-3"
          }
        >
          {hasImage ? (
            <div className="space-y-1.5">
              <Label htmlFor={`slot-alt-${title}`}>Texto alternativo</Label>
              <Input
                id={`slot-alt-${title}`}
                value={alt}
                maxLength={200}
                disabled={!canEdit || busy}
                onChange={(event) => setAlt(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Descreve a imagem para quem não a vê. Obrigatório antes de publicar no site.
              </p>
            </div>
          ) : null}

          <FormError message={error} />

          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              {canPick ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setPicking(true)}
                >
                  {hasImage ? "Substituir imagem" : "Escolher imagem"}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  O seu perfil não inclui a biblioteca de mídia.
                </p>
              )}
              {hasImage ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setPicked(null);
                    setRemoved(true);
                  }}
                >
                  Remover
                </Button>
              ) : null}
              {dirty ? (
                <Button type="button" disabled={busy} onClick={() => void save()}>
                  {busy ? "Salvando…" : "Salvar"}
                </Button>
              ) : null}
              {dirty && !busy ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setPicked(null);
                    setRemoved(false);
                    setAlt(image?.alt ?? "");
                  }}
                >
                  Descartar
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
        excludeVersionIds={image ? [image.versionId] : []}
        onConfirm={(items) => {
          setPicked(items[0] ?? null);
          setRemoved(false);
        }}
      />
    </section>
  );
}
