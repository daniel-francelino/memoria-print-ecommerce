import { History } from "lucide-react";
import { Section } from "@/components/erp/fairs/fair-panels-shared";
import type { MarketLogRow } from "@/lib/erp/markets/types";
import { formatDateTime } from "@/lib/shared/format";
import { MarketStateBadge } from "@/components/erp/markets/market-state-badge";

export function MarketHistory({ log }: { log: MarketLogRow[] }) {
  return (
    <Section title="Histórico de estados" icon={History}>
      {log.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não há mudanças registradas.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {log.map((entry) => (
            <li key={entry.id} className="space-y-0.5">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  {entry.fromState ? (
                    <>
                      <MarketStateBadge state={entry.fromState} />
                      <span aria-hidden="true">→</span>
                    </>
                  ) : null}
                  <MarketStateBadge state={entry.toState} />
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(entry.createdAt)}
                </span>
              </div>
              <p className="text-muted-foreground">{entry.reason}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
