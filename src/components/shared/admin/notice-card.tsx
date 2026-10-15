import { TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A full-page notice for the public pages and the screens outside the backoffice layout (link
 * expired, nothing to show…): an icon, the page title, a sentence and an optional action. The
 * backoffice uses `EmptyState` inside its own layout (docs/auditoria-componentes-reutilizaveis.md, R4).
 */
export function NoticeCard({
  title,
  text,
  action,
  icon: Icon = TriangleAlert,
}: {
  title: string;
  text: string;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center">
      <Icon className="size-8 text-muted-foreground" aria-hidden="true" />
      <h1 className="heading-section text-foreground">{title}</h1>
      <p className="text-sm text-muted-foreground">{text}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
