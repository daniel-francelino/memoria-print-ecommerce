import type { UseQueryResult } from "@tanstack/react-query";
import { PowerOff, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
  EMPTY_COPY,
  ReportEmptyCause,
  type StateCopy,
} from "@/lib/analytics/overview/states-texts";
import type { Failure } from "@/lib/shared/server-utils";
import { ReportBody } from "./report-body";
import { OverviewEmpty } from "./overview-parts";
import { useTrackingOff } from "./use-tracking-off";

export type Loaded<T> = { ok: true; report: T };

function CardEmpty({
  icon,
  copy,
  offAware,
  art,
}: {
  icon: LucideIcon;
  copy: StateCopy;
  offAware: boolean;
  art?: ReactNode;
}) {
  const trackingOff = useTrackingOff();
  if (offAware && trackingOff) {
    const off = EMPTY_COPY[ReportEmptyCause.TrackingOff];
    return <OverviewEmpty icon={PowerOff} title={off.title} description={off.description} />;
  }
  return <OverviewEmpty icon={icon} title={copy.title} description={copy.description} art={art} />;
}

export function CardBody<T>({
  query,
  isEmpty,
  emptyCopy,
  icon,
  skeleton,
  offAware = true,
  emptyArt,
  children,
}: {
  query: UseQueryResult<Loaded<T> | Failure>;
  isEmpty: (report: T) => boolean;
  emptyCopy: StateCopy | ((report: T) => StateCopy);
  icon: LucideIcon;
  skeleton: ReactNode;
  offAware?: boolean;
  emptyArt?: ReactNode;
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
            art={emptyArt}
          />
        ) : (
          children(report)
        )
      }
    </ReportBody>
  );
}
