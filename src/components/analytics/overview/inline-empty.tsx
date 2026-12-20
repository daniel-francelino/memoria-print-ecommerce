import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";

export function InlineEmpty({ text, icon: Icon = Inbox }: { text: string; icon?: LucideIcon }) {
  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}
