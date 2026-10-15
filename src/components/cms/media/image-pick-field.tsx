import { ImagePlus } from "lucide-react";
import { useState } from "react";

import { InfoTip } from "@/components/shared/admin/info-tip";
import { MediaPicker } from "@/components/shared/media/media-picker";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import type { ImageRef } from "@/lib/shared/content/blocks";

/**
 * One image of the content, chosen from the library (the shared picker, which also uploads), or
 * left empty. Choosing never publishes: the web copies go to
 * the public space only when the site is published.
 */
export function ImagePickField({
  label,
  hint,
  value,
  pictureUrl,
  onChange,
  emptyText = "",
  disabled,
}: {
  label: string;
  hint?: string | undefined;
  value: ImageRef | null;
  /** Thumbnail of the chosen image; undefined while it is still being fetched, null if there is none. */
  pictureUrl: string | null | undefined;
  /** The new value and, when just picked, its thumbnail. */
  onChange: (value: ImageRef | null, thumbUrl?: string | null) => void;
  emptyText?: string;
  disabled: boolean;
}) {
  const auth = useAuth();
  const canPick = can(auth, "media.view");
  const [open, setOpen] = useState(false);

  return (
    <div className="flex items-start gap-3">
      {value && pictureUrl === undefined ? (
        <Skeleton
          role="status"
          aria-label="Carregando a imagem"
          className="size-20 shrink-0 rounded-xl"
        />
      ) : (
        <MediaThumb
          url={value ? pictureUrl : null}
          alt=""
          fit="contain"
          className="size-20 shrink-0 rounded-xl border border-border"
        />
      )}
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          {label}
          <InfoTip label={`Sobre: ${label}`}>
            {hint ? `${hint} ` : ""}A imagem escolhida só fica disponível no site ao publicar.
          </InfoTip>
        </p>
        {!value ? <p className="text-xs text-muted-foreground">{emptyText}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || !canPick}
            onClick={() => setOpen(true)}
          >
            <ImagePlus aria-hidden />
            {value ? "Trocar" : "Escolher da biblioteca"}
          </Button>
        </div>
        {!canPick ? (
          <p className="text-xs text-muted-foreground">
            Escolher imagens exige acesso à biblioteca de mídia.
          </p>
        ) : null}
      </div>
      {open ? (
        <MediaPicker
          open={open}
          onOpenChange={setOpen}
          max={1}
          title={`Escolher: ${label}`}
          onConfirm={(items) => {
            const version = items[0]?.version;
            if (version) onChange({ versionId: version.id }, version.thumbUrl);
            setOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
