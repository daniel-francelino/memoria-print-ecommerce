import type { UseQueryResult } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ReportEmptyCause, type StateCopy } from "@/lib/analytics/overview/states-texts";
import type { Failure } from "@/lib/shared/server-utils";
import { ReportBody } from "./report-body";
import { ReportEmpty } from "./report-empty";
import { useTrackingOff } from "./use-tracking-off";

export type Loaded<T> = { ok: true; report: T };

function CardEmpty({
  icon,
  copy,
  offAware,
}: {
  icon: LucideIcon;
  copy: StateCopy;
  offAware: boolean;
}) {
  const trackingOff = useTrackingOff();
  if (offAware && trackingOff) {
    return <ReportEmpty variant="compact" cause={ReportEmptyCause.TrackingOff} />;
  }
  return (
    <ReportEmpty variant="compact" icon={icon} title={copy.title} description={copy.description} />
  );
}

export function CardBody<T>({
  query,
  isEmpty,
  emptyCopy,
  icon,
  skeleton,
  offAware = true,
  children,
}: {
  query: UseQueryResult<Loaded<T> | Failure>;
  isEmpty: (report: T) => boolean;
  emptyCopy: StateCopy | ((report: T) => StateCopy);
  icon: LucideIcon;
  skeleton: ReactNode;
  offAware?: boolean;
  children: (report: T) => ReactNode;
}) {
  return (
    <ReportBody
      result={query.data}
      pending={query.isPending}
      failed={query.isError}
      fetching={query.isFetching}
      onRetry={() => void query.refetch()}
      skeleton={skeleton}
    >
      {(report) =>
        isEmpty(report) ? (
          <CardEmpty
            icon={icon}
            copy={typeof emptyCopy === "function" ? emptyCopy(report) : emptyCopy}
            offAware={offAware}
          />
        ) : (
          children(report)
        )
      }
    </ReportBody>
  );
}
