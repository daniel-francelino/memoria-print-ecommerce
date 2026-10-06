import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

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
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="font-display text-xl text-foreground">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Keeps the height of a block while its data arrives. */
export function BlockSkeleton({ rows = 2, height = "h-20" }: { rows?: number; height?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="status" aria-label="A carregar">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className={`${height} w-full rounded-2xl`} />
      ))}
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
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 text-sm"
    >
      <span className="text-foreground">{message}</span>
      <Button type="button" variant="outline" size="sm" disabled={retrying} onClick={onRetry}>
        Tentar novamente
      </Button>
    </div>
  );
}

/** Every dashboard query refreshes when the tab is focused again and once a minute. */
export const LIVE = { refetchInterval: 60_000, refetchOnWindowFocus: true } as const;

export const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** Time of a query as "14:32" (Lisbon), for "Atualizado às". */
export const clockTime = (iso: string) =>
  iso
    ? new Intl.DateTimeFormat("pt-PT", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Lisbon",
      }).format(new Date(iso))
    : "";
