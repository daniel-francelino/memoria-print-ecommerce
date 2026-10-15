import { Link } from "@tanstack/react-router";
import { CalendarDays, Hourglass, type LucideIcon } from "lucide-react";

import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import {
  ArchivedBadge,
  BalancePendingBadge,
  FairKindBadge,
  FairStatusBadge,
} from "@/components/erp/fairs/fair-status-badge";
import { fairTitle, type FairListItem, FairStatus } from "@/lib/erp/fairs/types";
import { formatDate } from "@/lib/shared/format";
import { ALL } from "@/lib/shared/enums";

export const FAIR_PAGE_SIZE = 10;

export type FairTab = "active" | "held" | "closed" | "all";

export const fairTabs: { value: FairTab; label: string; icon?: LucideIcon }[] = [
  { value: "active", label: "Em preparação", icon: Hourglass },
  { value: "held", label: "Realizadas" },
  { value: "closed", label: "Canceladas e recusadas" },
  { value: ALL, label: "Todas" },
];

/** Why a fair cannot be deleted, or `null` when it can (the server also checks its activity). */
export const fairDeleteBlock = (fair: Pick<FairListItem, "status">) =>
  fair.status === FairStatus.Evaluating
    ? null
    : "Só se excluem as edições em avaliação. Arquive esta feira em vez de excluindo.";

const dates = (fair: Pick<FairListItem, "startsOn" | "endsOn">) =>
  fair.startsOn
    ? `${formatDate(fair.startsOn)}${fair.endsOn && fair.endsOn !== fair.startsOn ? ` a ${formatDate(fair.endsOn)}` : ""}`
    : "Datas por definir";

export const fairColumns: DataTableColumn<FairListItem>[] = [
  {
    id: "name",
    sortable: true,
    label: "Feira",
    cell: (fair) => (
      <RecordCell
        subtitle={[fair.venueName, fair.seriesName ? `série ${fair.seriesName}` : null]
          .filter(Boolean)
          .join(" · ")}
        truncateSubtitle
      >
        <Link to="/admin/fairs/$fairId" params={{ fairId: fair.id }}>
          {fairTitle(fair)}
        </Link>
      </RecordCell>
    ),
  },
  { id: "kind", label: "Tipo", cell: (fair) => <FairKindBadge kind={fair.kind} /> },
  {
    id: "dates",
    sortable: true,
    label: "Datas",
    cell: (fair) => (
      <span className="flex items-center gap-1.5">
        <CalendarDays className="size-3.5 shrink-0 text-argila" aria-hidden="true" />
        {dates(fair)}
      </span>
    ),
  },
  {
    id: "status",
    label: "Estado",
    cell: (fair) => (
      <div className="flex flex-wrap items-center gap-1.5">
        <FairStatusBadge status={fair.status} />
        {fair.balancePending ? <BalancePendingBadge /> : null}
        {fair.archived ? <ArchivedBadge /> : null}
      </div>
    ),
  },
];
