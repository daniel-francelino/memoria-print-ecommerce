import {
  AlertTriangle,
  CalendarDays,
  Hammer,
  LayoutDashboard,
  Trophy,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/shared/ui/button";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { cn } from "@/lib/shared/utils";
import { LOCALE } from "@/lib/shared/format";
import { SectionCard } from "@/components/shared/admin/section-card";

/** A section of the dashboard: heading, optional side action and its content. */
export function DashboardBlock({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const BlockIcon = blockIcons[id] ?? LayoutDashboard;
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="flex items-center gap-2 heading-card text-foreground">
          <BlockIcon className="size-5 text-muted-foreground" aria-hidden="true" />
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const blockIcons: Record<string, LucideIcon> = {
  "dash-attention": AlertTriangle,
  "dash-money": Wallet,
  "dash-pipeline": Hammer,
  "dash-top": Trophy,
  "dash-week": CalendarDays,
};

/** Keeps the height of a block while its data arrives. */
export function BlockSkeleton({
  rows = 2,
  height = "h-20",
  stack = false,
}: {
  rows?: number;
  height?: string;
  /** One column (lists and blocks that live in a half-width column) instead of a grid of cards. */
  stack?: boolean;
}) {
  return (
    <div
      className={cn("grid gap-3", !stack && "sm:grid-cols-2")}
      role="status"
      aria-busy="true"
      aria-label="Carregando"
    >
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className={`${height} w-full rounded-2xl`} />
      ))}
    </div>
  );
}

/** Nothing to show yet: a centred icon with a short text, in a box tall enough not to look broken. */
export function BlockEmpty({
  icon: Icon,
  children,
  className,
  framed = true,
}: {
  icon: LucideIcon;
  children: ReactNode;
  className?: string;
  /** Own border and background; turn off when the empty message sits inside another card. */
  framed?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-h-40 flex-col items-center justify-center gap-3 px-6 py-8 text-center",
        framed && "rounded-2xl border border-border bg-card",
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-areia-escura text-muted-foreground">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <p className="max-w-xs text-sm text-muted-foreground">{children}</p>
    </div>
  );
}

/** A block that failed, with a way to try again; the rest of the page keeps working. */
export function BlockError({
  message,
  onRetry,
  retrying,
}: {
  message: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <SectionCard
      padding="sm"
      as="div"
      className="flex flex-wrap items-center justify-between gap-3 text-sm"
      role="alert"
    >
      <span className="text-foreground">{message}</span>
      <Button type="button" variant="outline" size="sm" disabled={retrying} onClick={onRetry}>
        Tentar novamente
      </Button>
    </SectionCard>
  );
}

/** Every dashboard query refreshes when the tab is focused again and once a minute. */
export const LIVE = { refetchInterval: 60_000, refetchOnWindowFocus: true } as const;

export const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** Time of a query as "14:32" (Lisbon), for "Atualizado às". */
export const clockTime = (iso: string) =>
  iso
    ? new Intl.DateTimeFormat(LOCALE, {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Lisbon",
      }).format(new Date(iso))
    : "";
