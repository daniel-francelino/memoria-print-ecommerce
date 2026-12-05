import type { LucideIcon } from "lucide-react";

export function PanelTitle({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <h2 className="flex items-center gap-2 heading-card text-foreground">
      <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
      {children}
    </h2>
  );
}
