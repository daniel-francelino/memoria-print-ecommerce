import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function DashedEmpty({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-[14px] border border-dashed border-border bg-areia-clara px-5 py-6 text-center">
      <span
        aria-hidden="true"
        className="mb-3 inline-flex size-[52px] items-center justify-center rounded-full border border-border bg-card text-primary"
      >
        <Icon className="size-6" />
      </span>
      <p className="font-display text-lg font-medium text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      {children ? <div className="mt-4 w-full max-w-xs">{children}</div> : null}
    </div>
  );
}
