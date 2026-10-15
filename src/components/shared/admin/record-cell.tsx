import type { ReactNode } from "react";
import { ZoomableThumb } from "@/components/shared/media/zoomable-thumb";

export function RecordCell({
  children,
  subtitle,
  showThumb = false,
  thumbUrl,
  thumbTitle,
  truncateSubtitle = false,
}: {
  children: ReactNode;
  subtitle?: ReactNode;
  showThumb?: boolean;
  thumbUrl?: string | undefined;
  thumbTitle?: string;
  truncateSubtitle?: boolean;
}) {
  const title = (
    <div className="min-w-0">
      <div className="[&_a]:font-medium [&_a]:text-azul [&_a]:underline-offset-4 hover:[&_a]:underline focus-visible:[&_a]:outline-none focus-visible:[&_a]:ring-2 focus-visible:[&_a]:ring-ring">
        {children}
      </div>
      {subtitle ? (
        <div
          className={`mt-1 max-w-md text-sm text-muted-foreground ${
            truncateSubtitle ? "truncate" : "whitespace-normal"
          }`}
        >
          {subtitle}
        </div>
      ) : null}
    </div>
  );

  if (!showThumb) return <div className="min-w-40">{title}</div>;
  return (
    <div className="flex min-w-56 items-center gap-3">
      <ZoomableThumb
        url={thumbUrl}
        title={thumbTitle ?? "registro"}
        className="size-12 shrink-0 rounded-md"
      />
      {title}
    </div>
  );
}
