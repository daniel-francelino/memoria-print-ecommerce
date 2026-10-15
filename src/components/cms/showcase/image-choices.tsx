import { Check } from "lucide-react";

import { MediaThumb } from "@/components/shared/media/media-thumb";
import { WarningTip } from "@/components/shared/admin/warning-tip";
import { cn } from "@/lib/shared/utils";

export type ImageChoice = {
  versionId: string;
  /** Where it comes from (a product name, «Principal»…). */
  source: string;
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
};

type Picture = Pick<ImageChoice, "thumbUrl" | "width" | "height">;

/** Below this width an image looks soft on large screens. */
const MIN_WIDTH = 1000;

function Size({ picture }: { picture: Picture | null }) {
  if (!picture?.width || !picture.height) return null;
  const small = picture.width < MIN_WIDTH;
  return (
    <span className={cn("text-xs", small ? "text-terracota-escura" : "text-muted-foreground")}>
      {picture.width} × {picture.height} px
      {small ? (
        <WarningTip
          label="Pequena para o site"
          className="ml-1"
        >{`Pequena para o site: abaixo de ${MIN_WIDTH} px de largura a imagem fica sem nitidez em telas grandes.`}</WarningTip>
      ) : null}
    </span>
  );
}

/**
 * Choice of one image among those allowed (radio buttons with thumbnails). The first option is
 * the default (`null`): the image the ERP already gives (main image, ERP cover).
 */
export function ImageChoices({
  label,
  hint,
  value,
  onChange,
  defaultOption,
  choices,
  error,
  disabled,
}: {
  label: string;
  hint?: string;
  value: string | null;
  onChange: (value: string | null) => void;
  defaultOption: { label: string; picture: Picture | null; emptyText: string };
  choices: ImageChoice[];
  error?: string | undefined;
  disabled?: boolean;
}) {
  const options = [
    { key: "default", versionId: null, label: defaultOption.label, picture: defaultOption.picture },
    ...choices.map((choice) => ({
      key: choice.versionId,
      versionId: choice.versionId as string | null,
      label: choice.source,
      picture: choice as Picture,
    })),
  ];

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground">{label}</legend>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <div
        role="radiogroup"
        aria-label={label}
        aria-invalid={error ? true : undefined}
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
      >
        {options.map((option) => {
          const selected = option.versionId === value;
          return (
            <button
              key={option.key}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onChange(option.versionId)}
              className={cn(
                "relative flex flex-col gap-1.5 rounded-xl border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                selected ? "border-primary bg-accent" : "border-border hover:bg-accent",
              )}
            >
              <MediaThumb
                url={option.picture?.thumbUrl}
                alt=""
                fit="contain"
                className="aspect-square w-full rounded-lg"
              />
              <span className="line-clamp-2 text-xs font-medium text-foreground">
                {option.label}
              </span>
              {option.versionId === null && !option.picture ? (
                <span className="text-xs text-muted-foreground">{defaultOption.emptyText}</span>
              ) : (
                <Size picture={option.picture} />
              )}
              {selected ? (
                <span className="absolute right-3 top-3 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-4" aria-hidden />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </fieldset>
  );
}
