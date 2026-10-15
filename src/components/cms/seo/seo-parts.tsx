import { useQuery } from "@tanstack/react-query";
import { Eye, Info } from "lucide-react";
import { useState } from "react";

import { ImagePickField } from "@/components/cms/media/image-pick-field";
import { MediaThumb } from "@/components/shared/media/media-thumb";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { getSiteImagePictures } from "@/lib/cms/media/media.functions";
import type { Language, Translatable } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";

/** How the result might look in a search engine, per language (falls back to Portuguese). */
export function SearchPreview({
  seo,
  siteUrl,
  path = "",
  sticky = true,
  image = null,
}: {
  seo: { title: Translatable; description: Translatable };
  siteUrl: string;
  /** Address of the page, shown after the site (the home has none). */
  path?: string;
  sticky?: boolean;
  /** The share picture: shown as the card a social network or messenger would build. */
  image?: { versionId: string } | null | undefined;
}) {
  const picture = useQuery({
    queryKey: ["site-image-pictures", image?.versionId ?? ""],
    queryFn: () => getSiteImagePictures({ data: { ids: image ? [image.versionId] : [] } }),
    enabled: Boolean(image),
  });
  const imageUrl = image && picture.data?.ok ? picture.data.pictures[image.versionId] : null;
  const lang: Language = "pt";
  const title = seo.title[lang] || seo.title.pt;
  const description = seo.description[lang] || seo.description.pt;
  const host = siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");

  return (
    <aside
      className={cn(
        "h-fit space-y-3 rounded-2xl border border-border bg-card p-5",
        sticky ? "lg:sticky lg:top-20" : "",
      )}
    >
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 heading-card text-foreground">
          <Eye className="size-5 text-muted-foreground" aria-hidden="true" />
          Pré-visualização
        </h2>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Sobre a pré-visualização"
                className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Info className="size-4" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              Aproximação: cada buscador decide como mostra o resultado.
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <div className="space-y-1 rounded-xl border border-border bg-background p-4">
        <p className="truncate text-xs text-muted-foreground">
          {host || "memoriaprint.pt"}
          {path}
        </p>
        <p className="line-clamp-2 text-lg leading-snug text-azul">{title || "Sem título"}</p>
        <p className="line-clamp-3 text-sm text-muted-foreground">
          {description || "Sem descrição."}
        </p>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-background">
        {image && picture.isLoading ? (
          <Skeleton className="aspect-[1.91/1] w-full rounded-none" />
        ) : (
          <MediaThumb
            url={imageUrl?.displayUrl ?? imageUrl?.thumbUrl ?? null}
            alt=""
            fit="cover"
            className="aspect-[1.91/1] w-full rounded-none"
          />
        )}
        <div className="space-y-0.5 border-t border-border p-3">
          <p className="truncate text-xs uppercase text-muted-foreground">
            {host || "memoriaprint.pt"}
          </p>
          <p className="line-clamp-1 text-sm font-medium text-foreground">
            {title || "Sem título"}
          </p>
        </div>
      </div>
      {!image ? (
        <p className="text-xs text-muted-foreground">
          Sem imagem de compartilhamento: redes e mensagens mostram o link sem imagem.
        </p>
      ) : null}
    </aside>
  );
}

/** The share picture (Open Graph) of the site or of a page, with its thumbnail. */
export function OgImageField({
  value,
  onChange,
  emptyText,
  disabled,
}: {
  value: { versionId: string } | null;
  onChange: (value: { versionId: string } | null) => void;
  emptyText?: string;
  disabled: boolean;
}) {
  const [pickedUrl, setPickedUrl] = useState<Record<string, string | null>>({});
  const picture = useQuery({
    queryKey: ["site-image-pictures", value?.versionId ?? ""],
    queryFn: () => getSiteImagePictures({ data: { ids: value ? [value.versionId] : [] } }),
    enabled: Boolean(value && !(value.versionId in pickedUrl)),
  });
  const url = value
    ? (pickedUrl[value.versionId] ??
      (picture.isLoading
        ? undefined
        : picture.data?.ok
          ? picture.data.pictures[value.versionId]?.thumbUrl
          : null))
    : null;
  return (
    <ImagePickField
      label="Imagem de compartilhamento"
      hint="Mostrada quando a página é compartilhada (redes, mensagens). Ideal: 1200 × 630 px."
      value={value}
      pictureUrl={url}
      emptyText={emptyText ?? "Nenhuma imagem escolhida"}
      onChange={(next, thumb) => {
        if (next && thumb !== undefined) {
          setPickedUrl((current) => ({ ...current, [next.versionId]: thumb }));
        }
        onChange(next);
      }}
      disabled={disabled}
    />
  );
}
