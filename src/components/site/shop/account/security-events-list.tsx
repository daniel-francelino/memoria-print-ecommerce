import { useQuery } from "@tanstack/react-query";
import { History, ShieldCheck } from "lucide-react";
import { useMemo } from "react";
import { AccountCard } from "@/components/site/shop/account/account-card";
import { ActivityListSkeleton } from "@/components/site/shop/account/sessions-skeleton";
import { ShopError } from "@/components/site/shop/shop-states";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatDayIn, formatTimeIn } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { listSecurityEvents } from "@/lib/site/shop/account/account-security.functions";
import {
  DayGroupKind,
  groupSecurityEventsByDay,
  securityEventIconOf,
  securityEventKeyOf,
  securityEventLabel,
  type SecurityEventDayGroup,
} from "@/lib/site/shop/account/account-security-view";
import { AccountQuery } from "@/lib/site/shop/account/account-settings-paths";

const LOCKED_KEY = "locked";

export function SecurityEventsList() {
  const language = useShopLanguage();
  const texts = useShopTexts().account.sessions.activity;
  const query = useQuery({
    queryKey: [AccountQuery.SecurityEvents],
    queryFn: () => listSecurityEvents({ data: {} }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const groups = useMemo(() => groupSecurityEventsByDay(query.data ?? []), [query.data]);

  const groupTitle = (group: SecurityEventDayGroup) => {
    if (group.kind === DayGroupKind.Today) return texts.today;
    if (group.kind === DayGroupKind.Yesterday) return texts.yesterday;
    return formatDayIn(group.sample, language);
  };

  return (
    <AccountCard title={texts.heading} icon={History} index={1}>
      {query.isPending ? <ActivityListSkeleton /> : null}
      {query.isError ? (
        <ShopError message={texts.loadError} onRetry={() => void query.refetch()} />
      ) : null}
      {query.data && query.data.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-tinta-suave">
          <ShieldCheck className="size-5 shrink-0 text-tinta" aria-hidden />
          {texts.empty}
        </p>
      ) : null}
      {groups.length > 0 ? (
        <div aria-label={texts.listLabel} role="group" className="flex flex-col gap-4">
          {groups.map((group) => (
            <section key={group.dayKey} className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold text-tinta">{groupTitle(group)}</h3>
              <ul className="flex flex-col">
                {group.events.map((event, index) => {
                  const Icon = securityEventIconOf(event.kind);
                  const locked = securityEventKeyOf(event.kind) === LOCKED_KEY;
                  return (
                    <li
                      key={`${event.kind}-${event.createdAt}-${index}`}
                      className="flex items-start gap-3 border-b border-borda py-3 last:border-b-0"
                    >
                      <Icon
                        className={cn(
                          "mt-0.5 size-5 shrink-0",
                          locked ? "text-terracota-escura" : "text-tinta-suave",
                        )}
                        aria-hidden
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                        <span
                          className={cn(
                            "[overflow-wrap:anywhere]",
                            locked ? "text-terracota-escura" : "text-tinta",
                          )}
                        >
                          {securityEventLabel(event.kind, texts.events, texts.unknown)}
                        </span>
                        <time
                          dateTime={event.createdAt}
                          className="text-sm tabular-nums text-tinta-suave"
                        >
                          {formatTimeIn(event.createdAt, language)}
                        </time>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      ) : null}
    </AccountCard>
  );
}
