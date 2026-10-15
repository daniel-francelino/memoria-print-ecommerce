import { FileText, ImageOff } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/shared/utils";

export function MediaThumb({
  url,
  alt,
  className,
  fit = "cover",
  document = false,
}: {
  url: string | null | undefined;
  alt: string;
  className?: string;
  fit?: "cover" | "contain";
  document?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (document) {
    return (
      <span
        className={cn(
          "flex flex-col items-center justify-center gap-1 bg-muted text-muted-foreground",
          className,
        )}
        role="img"
        aria-label={alt || "Documento PDF"}
      >
        <FileText className="size-1/3 max-h-10 max-w-10" aria-hidden />
        <span className="text-xs font-semibold tracking-wide">PDF</span>
      </span>
    );
  }

  if (!url || failed) {
    return (
      <span
        className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}
        role="img"
        aria-label={alt || "Sem imagem"}
      >
        <ImageOff className="size-1/3 max-h-8 max-w-8" aria-hidden />
      </span>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn("bg-muted", fit === "cover" ? "object-cover" : "object-contain", className)}
    />
  );
}
