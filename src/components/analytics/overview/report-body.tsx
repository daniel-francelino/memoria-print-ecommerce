import type { ReactNode } from "react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { Button } from "@/components/shared/ui/button";
import { LOAD_ERROR_FALLBACK, RETRY } from "@/lib/analytics/overview/analytics-texts";
import type { Failure } from "@/lib/shared/server-utils";

type Loaded<T> = { ok: true; report: T };

export function ReportBody<T>({
  result,
  pending,
  failed,
  onRetry,
  skeleton = <ListSkeleton rows={3} />,
  children,
}: {
  result: Loaded<T> | Failure | undefined;
  pending: boolean;
  failed: boolean;
  onRetry: () => void;
  skeleton?: ReactNode;
  children: (report: T) => ReactNode;
}) {
  if (pending) return <>{skeleton}</>;
  const message = failed ? LOAD_ERROR_FALLBACK : result && !result.ok ? result.message : null;
  if (message || !result || !result.ok) {
    return (
      <AlertBanner
        variant="error"
        action={
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            {RETRY}
          </Button>
        }
      >
        {message ?? LOAD_ERROR_FALLBACK}
      </AlertBanner>
    );
  }
  return <>{children(result.report)}</>;
}
