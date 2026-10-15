import { cn } from "@/lib/shared/utils";

export type Localized = Record<string, unknown>;

export const str = (value: unknown) => (typeof value === "string" ? value : "");

export function Picture({
  url,
  alt,
  className,
}: {
  url: string | null;
  alt: string;
  className: string;
}) {
  return url ? (
    <img src={url} alt={alt} loading="lazy" className={cn("object-cover", className)} />
  ) : (
    <div
      role="img"
      aria-label={alt || "Imagem por escolher"}
      className={cn(
        "flex items-center justify-center bg-areia-escura text-sm text-tinta-suave",
        className,
      )}
    >
      Imagem por escolher
    </div>
  );
}

export function Heading({ eyebrow, heading }: { eyebrow?: string; heading: string }) {
  return (
    <>
      {eyebrow ? <p className="font-hand text-2xl text-terracota-escura">{eyebrow}</p> : null}
      {heading ? (
        <h2 className="font-display text-3xl leading-tight font-semibold text-tinta sm:text-4xl">
          {heading}
        </h2>
      ) : null}
    </>
  );
}
