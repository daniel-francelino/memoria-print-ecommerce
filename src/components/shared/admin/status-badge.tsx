import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/shared/ui/badge";
import { cn } from "@/lib/shared/utils";

/**
 * What a status means, not what colour it is (docs/design-system.md, 6.4). The label is always in
 * the text colour (readable on every tone) and the meaning is carried by the icon, the border and
 * the tint, so a status is never told by colour alone.
 */
export type StatusTone = "success" | "negative" | "draft" | "info" | "warning" | "neutral";

const tones: Record<StatusTone, { box: string; icon: string; text: string }> = {
  success: { box: "border-cacto/40 bg-cacto/10", icon: "text-cacto", text: "text-foreground" },
  negative: {
    box: "border-terracota/40 bg-terracota/10",
    icon: "text-terracota-escura",
    text: "text-foreground",
  },
  draft: { box: "border-argila/40 bg-argila/10", icon: "text-argila", text: "text-foreground" },
  info: { box: "border-azul/40 bg-azul/10", icon: "text-azul", text: "text-foreground" },
  warning: {
    box: "border-amarelo/50 bg-amarelo/10",
    icon: "text-foreground",
    text: "text-foreground",
  },
  neutral: {
    box: "border-border bg-muted",
    icon: "text-muted-foreground",
    text: "text-muted-foreground",
  },
};

/** A compact status label: an icon sized to the text, then the label, tinted by its tone. */
export function StatusBadge({
  tone,
  icon: Icon,
  children,
  className,
  iconClassName,
  title,
}: {
  tone: StatusTone;
  icon: LucideIcon;
  children: ReactNode;
  className?: string;
  /** Overrides the icon size (the compact badges use `size-3.5`). */
  iconClassName?: string;
  title?: string;
}) {
  const style = tones[tone];
  return (
    <Badge
      variant="outline"
      title={title}
      className={cn("gap-1.5", style.box, style.text, className)}
    >
      <Icon className={cn("size-3", style.icon, iconClassName)} aria-hidden="true" />
      {children}
    </Badge>
  );
}
