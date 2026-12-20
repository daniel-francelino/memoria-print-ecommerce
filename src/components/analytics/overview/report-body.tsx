import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { BlockSkeleton, StatusSkeleton } from "@/components/shared/admin/skeletons";
import { Button } from "@/components/shared/ui/button";
import {
  STATE_ERROR_DESCRIPTION,
  STATE_ERROR_TITLE,
  STATE_LOADING_LABEL,
  STATE_RETRY,
  STATE_RETRYING,
} from "@/lib/analytics/overview/states-texts";
import type { Failure } from "@/lib/shared/server-utils";

type Loaded<T> = { ok: true; report: T };

const DEFAULT_SKELETON_ROWS = 3;

function DefaultSkeleton() {
  return (
    <StatusSkeleton label={STATE_LOADING_LABEL}>
      {Array.from({ length: DEFAULT_SKELETON_ROWS }, (_, index) => (
        <BlockSkeleton key={index} className="h-24 w-full rounded-2xl" />
      ))}
    </StatusSkeleton>
  );
}

export function ReportBody<T>({
  result,
  pending,
  failed,
  fetching = false,
  onRetry,
  skeleton = <DefaultSkeleton />,
  children,
}: {
  result: Loaded<T> | Failure | undefined;
  pending: boolean;
  failed: boolean;
  fetching?: boolean;
  onRetry: () => void;
  skeleton?: ReactNode;
  children: (report: T) => ReactNode;
}) {
  if (pending) return <>{skeleton}</>;
  const message = failed ? null : result && !result.ok ? result.message : null;
  if (failed || message || !result || !result.ok) {
    return (
      <div role="alert" aria-busy={fetching} className="flex min-h-32 flex-col justify-center">
        <EmptyState
          icon={TriangleAlert}
          title={STATE_ERROR_TITLE}
          description={message ?? STATE_ERROR_DESCRIPTION}
          action={
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={fetching}
              onClick={onRetry}
            >
              {fetching ? STATE_RETRYING : STATE_RETRY}
            </Button>
          }
        />
      </div>
    );
  }
  return <>{children(result.report)}</>;
}
