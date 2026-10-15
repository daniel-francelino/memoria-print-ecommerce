import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CalendarClock,
  ClipboardList,
  ListChecks,
  PackageCheck,
  Tent,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import {
  BlockEmpty,
  BlockError,
  BlockSkeleton,
  DashboardBlock,
  LIVE,
} from "@/components/erp/dashboard/dashboard-block";
import { Badge } from "@/components/shared/ui/badge";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getWeek } from "@/lib/erp/dashboard/dashboard.functions";
import { weekKindLabels, type WeekItem, WeekKind } from "@/lib/erp/dashboard/types";
import { todayLisbon } from "@/lib/erp/reports/dates";
import { LOCALE } from "@/lib/shared/format";

const DAY = 86_400_000;
const addDays = (date: string, days: number) =>
  new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);

const kindIcon: Record<WeekKind, LucideIcon> = {
  [WeekKind.OrderDue]: ClipboardList,
  [WeekKind.Fair]: Tent,
  [WeekKind.FairTask]: ListChecks,
  [WeekKind.Installment]: Wallet,
  [WeekKind.PurchaseArrival]: PackageCheck,
};

const weekday = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const dayLabel = (date: string, today: string) =>
  date === today
    ? "Hoje"
    : date === addDays(today, 1)
      ? "Amanhã"
      : weekday.format(new Date(`${date}T00:00:00Z`));

function Row({ item, today }: { item: WeekItem; today: string }) {
  const Icon = kindIcon[item.kind];
  return (
    // The path comes from the database and always points at an existing admin page.
    <Link
      to={item.link as "/admin"}
      className="flex items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-accent"
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{item.title}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {weekKindLabels[item.kind]}
          {item.subtitle ? ` · ${item.subtitle}` : ""}
        </span>
      </span>
      {item.overdue ? (
        <Badge
          variant="outline"
          className="border-terracota/40 bg-terracota/10 text-terracota-escura"
        >
          Em atraso
        </Badge>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">
          {dayLabel(item.onDate, today)}
        </span>
      )}
    </Link>
  );
}

/** What is late and what falls in the next seven days, from the sources the person may read. */
export function WeekAgenda() {
  const auth = useAuth();
  const today = todayLisbon();
  const query = useQuery({
    queryKey: ["dashboard", "week", today],
    queryFn: () => getWeek({ data: { to: addDays(today, 6) } }),
    ...LIVE,
  });

  if (query.isPending) {
    return (
      <DashboardBlock id="dash-week" title="Esta semana">
        <BlockSkeleton rows={5} height="h-14" stack />
      </DashboardBlock>
    );
  }
  if (!query.data?.ok) {
    return (
      <DashboardBlock id="dash-week" title="Esta semana">
        <BlockError
          message={query.data?.message ?? "Não foi possível carregar este bloco."}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </DashboardBlock>
    );
  }

  const { items, total } = query.data.week;
  return (
    <DashboardBlock
      id="dash-week"
      title="Esta semana"
      action={
        can(auth, "calendar.view") ? (
          <Link
            to="/admin/calendar"
            search={{ view: "week" }}
            className="text-sm text-primary underline-offset-4 hover:underline"
          >
            Abrir calendário
          </Link>
        ) : null
      }
    >
      {items.length === 0 ? (
        <BlockEmpty icon={CalendarClock} className="min-h-72">
          Nada agendado para os próximos 7 dias.
        </BlockEmpty>
      ) : (
        <div className="rounded-2xl border border-border bg-card p-2">
          <ul>
            {items.map((item) => (
              <li key={`${item.kind}-${item.refId}`}>
                <Row item={item} today={today} />
              </li>
            ))}
          </ul>
          {total > items.length ? (
            <p className="px-3 py-2 text-xs text-muted-foreground">
              Mostrando {items.length} de {total}. Abra cada módulo para ver o resto.
            </p>
          ) : null}
        </div>
      )}
    </DashboardBlock>
  );
}
