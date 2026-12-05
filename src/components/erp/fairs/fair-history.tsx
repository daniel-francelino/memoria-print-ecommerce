import { History } from "lucide-react";
import { eventLabels, fairStatusLabels, type FairDetail, FairStatus } from "@/lib/erp/fairs/types";
import { formatDateTime } from "@/lib/shared/format";
import { Section } from "./fair-panels-shared";

export function FairHistory({ fair }: { fair: FairDetail }) {
  return (
    <Section title="Histórico" icon={History}>
      {fair.status === FairStatus.Cancelled || fair.status === FairStatus.Rejected ? (
        <p className="text-sm text-foreground">
          {fairStatusLabels[fair.status]}
          {fair.cancelReason ? `: ${fair.cancelReason}` : ""}
        </p>
      ) : null}
      <ul className="space-y-1 text-sm">
        {fair.events.map((event) => (
          <li key={event.id} className="flex flex-wrap justify-between gap-2">
            <span className="text-foreground">
              {eventLabels[event.action] ?? event.action}
              {event.detail ? (
                <span className="text-muted-foreground"> — {event.detail}</span>
              ) : null}
            </span>
            <span className="text-xs text-muted-foreground">{formatDateTime(event.createdAt)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
