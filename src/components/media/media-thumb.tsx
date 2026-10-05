import { ImageOff } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils";

/**
 * An image from a signed URL, with a placeholder when there is none or it fails to load
 * (signed links expire; reloading the page fetches new ones).
 */
export function MediaThumb({
  url,
  alt,
  className,
  fit = "cover",
}: {
  url: string | null | undefined;
  /** Alternative text. Leave empty for decorative thumbnails next to a visible title. */
  alt: string;
  className?: string;
  fit?: "cover" | "contain";
}) {
  const [failed, setFailed] = useState(false);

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
