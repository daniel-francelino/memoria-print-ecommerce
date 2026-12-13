import type { ReactNode } from "react";
import { Button } from "@/components/shared/ui/button";
import { LOADING, LOAD_ERROR_FALLBACK, RETRY } from "@/lib/analytics/overview/analytics-texts";
import type { Failure } from "@/lib/shared/server-utils";

type Loaded<T> = { ok: true; report: T };

export function ReportBody<T>({
  result,
  pending,
  failed,
  onRetry,
  children,
}: {
  result: Loaded<T> | Failure | undefined;
  pending: boolean;
  failed: boolean;
  onRetry: () => void;
  children: (report: T) => ReactNode;
}) {
  if (pending) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {LOADING}
      </p>
    );
  }
  const message = failed ? LOAD_ERROR_FALLBACK : result && !result.ok ? result.message : null;
  if (message || !result || !result.ok) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
        <span>{message ?? LOAD_ERROR_FALLBACK}</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {RETRY}
        </Button>
      </div>
    );
  }
  return <>{children(result.report)}</>;
}
