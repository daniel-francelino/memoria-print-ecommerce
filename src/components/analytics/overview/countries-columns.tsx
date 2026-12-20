import { COL_TOTAL, GROUP_LABEL } from "@/lib/analytics/overview/analytics-texts";
import { VisitorGroup } from "@/lib/analytics/overview/country-constants";
import type { GroupCounts } from "@/lib/analytics/overview/country-derive";
import { CountCell } from "./count-cell";
import type { ReportColumn } from "./report-table";

export const groupColumnsOf = <R extends GroupCounts>(
  first: ReportColumn<R>,
  extra?: ReportColumn<R>,
): readonly ReportColumn<R>[] => [
  first,
  {
    header: GROUP_LABEL[VisitorGroup.Person],
    end: true,
    cell: (row) => <CountCell value={row.person} />,
  },
  {
    header: GROUP_LABEL[VisitorGroup.Robot],
    end: true,
    cell: (row) => <CountCell value={row.robot} />,
  },
  {
    header: GROUP_LABEL[VisitorGroup.AiOnRequest],
    end: true,
    cell: (row) => <CountCell value={row.ai} />,
  },
  { header: COL_TOTAL, end: true, cell: (row) => <CountCell value={row.total} strong /> },
  ...(extra ? [extra] : []),
];
