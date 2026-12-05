import { cn } from "@/lib/shared/utils";

const flags = import.meta.glob<string>("/node_modules/country-flag-icons/3x2/*.svg", {
  query: "?url&no-inline",
  import: "default",
  eager: true,
});

const flagUrl = (code: string) => flags[`/node_modules/country-flag-icons/3x2/${code}.svg`];

export function CountryFlag({ code, className }: { code: string; className?: string }) {
  const url = flagUrl(code);
  if (!url) return null;
  return (
    <img
      src={url}
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      className={cn(
        "h-3.5 w-5 shrink-0 rounded-[2px] border border-border/60 object-cover",
        className,
      )}
    />
  );
}
