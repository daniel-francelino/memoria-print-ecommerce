import { useQuery } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { useState } from "react";

import { ImagePickField } from "@/components/cms/image-pick-field";
import { LANGUAGE_LABELS } from "@/lib/language";
import { getSiteImagePictures } from "@/lib/site/media.functions";
import type { Language, Translatable } from "@/lib/site/types";
import { cn } from "@/lib/utils";

/** How the result might look in a search engine, per language (falls back to Portuguese). */
export function SearchPreview({
  seo,
  active,
  siteUrl,
  path = "",
  sticky = true,
}: {
  seo: { title: Translatable; description: Translatable };
  active: Language[];
  siteUrl: string;
  /** Address of the page, shown after the site (the home has none). */
  path?: string;
  sticky?: boolean;
}) {
  const [lang, setLang] = useState<Language>("pt");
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
      <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
        <Eye className="size-5 text-muted-foreground" aria-hidden="true" />
        Pré-visualização
      </h2>
      <div role="group" aria-label="Idioma da pré-visualização" className="flex flex-wrap gap-1">
        {active.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={item === lang}
            onClick={() => setLang(item)}
            className={cn(
              "min-h-9 rounded-full border px-3 text-xs",
              item === lang
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-foreground hover:bg-accent",
            )}
          >
            {LANGUAGE_LABELS[item]}
          </button>
        ))}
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
      <p className="text-xs text-muted-foreground">
        Aproximação: cada buscador decide como mostra o resultado.
      </p>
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
  emptyText: string;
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
      emptyText={emptyText}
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
