import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Plus, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { EmptyState } from "@/components/shared/admin/empty-state";
import { PageHeader } from "@/components/shared/admin/page-header";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { AgendaList } from "@/components/erp/calendar/agenda-list";
import { CalendarFilters, CalendarSidebar } from "@/components/erp/calendar/calendar-sidebar";
import { EntryDialog } from "@/components/erp/calendar/entry-dialog";
import { EventDialog } from "@/components/erp/calendar/event-dialog";
import { eventKinds, filterGroups, type FilterGroup } from "@/components/erp/calendar/event-kinds";
import { MonthGrid } from "@/components/erp/calendar/month-grid";
import { TimeGrid } from "@/components/erp/calendar/time-grid";
import { Button } from "@/components/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { getCalendarEvents } from "@/lib/erp/calendar/calendar.functions";
import {
  addDays,
  eachDay,
  periodTitle,
  rangeOf,
  shift,
  CalendarView,
} from "@/lib/erp/calendar/dates";
import type { CalendarEvent } from "@/lib/erp/calendar/types";
import { todayLisbon } from "@/lib/erp/reports/dates";
import { EventStatus } from "@/lib/erp/calendar/types";

const VIEWS: CalendarView[] = [
  CalendarView.Month,
  CalendarView.Week,
  CalendarView.Day,
  CalendarView.Agenda,
];
const viewLabels: Record<CalendarView, string> = {
  [CalendarView.Month]: "Mês",
  [CalendarView.Week]: "Semana",
  [CalendarView.Day]: "Dia",
  [CalendarView.Agenda]: "Programação",
};
const viewKeys: Record<string, CalendarView> = {
  m: CalendarView.Month,
  w: CalendarView.Week,
  d: CalendarView.Day,
  a: CalendarView.Agenda,
};
const GROUPS = filterGroups.map((group) => group.value);

type Search = {
  view?: CalendarView | undefined;
  date?: string | undefined;
  types?: string | undefined;
  hideDone?: true | undefined;
};

const isDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

export const Route = createFileRoute("/admin/_app/(erp)/calendar")({
  head: adminHead("Calendário"),
  beforeLoad: ({ context }) => requireAction(context, "calendar.view"),
  // The view, the day and the filters live in the URL: a calendar can be shared and survives a refresh.
  validateSearch: (search: Record<string, unknown>): Search => ({
    view: VIEWS.includes(search["view"] as CalendarView)
      ? (search["view"] as CalendarView)
      : undefined,
    date: isDate(search["date"]) ? search["date"] : undefined,
    types: typeof search["types"] === "string" ? search["types"].slice(0, 120) : undefined,
    hideDone: search["hideDone"] === true || search["hideDone"] === "true" ? true : undefined,
  }),
  component: CalendarPage,
});

/** Typing in a field must never trigger a shortcut. */
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

const PREFS_KEY = "memoria.calendar.prefs";
type Prefs = Pick<Search, "view" | "types" | "hideDone">;

/** What the person chose last time; storage can be unavailable (private window), so it never throws. */
const readPrefs = (): Prefs => {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? "{}") as Record<
      string,
      unknown
    >;
    return {
      view: VIEWS.includes(raw["view"] as CalendarView) ? (raw["view"] as CalendarView) : undefined,
      types: typeof raw["types"] === "string" ? raw["types"].slice(0, 120) : undefined,
      hideDone: raw["hideDone"] === true ? true : undefined,
    };
  } catch {
    return {};
  }
};
const writePrefs = (prefs: Prefs) => {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable */
  }
};

function CalendarPage() {
  const auth = useAuth();
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();
  const today = todayLisbon();

  const anchor = search.date ?? today;
  // On a phone the schedule is the natural view; elsewhere the month, as in Google Calendar.
  const [defaultView] = useState<CalendarView>(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches
      ? CalendarView.Agenda
      : CalendarView.Month,
  );
  const view = search.view ?? defaultView;
  const { from, to } = rangeOf(view, anchor);

  const activeGroups = useMemo(() => {
    if (search.types === undefined) return new Set<FilterGroup>(GROUPS);
    return new Set(
      search.types
        .split(",")
        .filter((item): item is FilterGroup => GROUPS.includes(item as FilterGroup)),
    );
  }, [search.types]);

  const [opened, setOpened] = useState<CalendarEvent | null>(null);
  const [editing, setEditing] = useState<{ id?: string; date: string; time?: string } | null>(null);
  const canManage = can(auth, "calendar.manage");

  const query = useQuery({
    queryKey: ["calendar", "period", from, to],
    queryFn: () => getCalendarEvents({ data: { from, to } }),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });

  // The schedule also shows what is late, even if it fell before the period.
  const lateQuery = useQuery({
    queryKey: ["calendar", "late", today],
    queryFn: () =>
      getCalendarEvents({ data: { from: addDays(today, -90), to: addDays(today, -1) } }),
    enabled: view === CalendarView.Agenda,
  });

  // Coming back to the calendar without a view in the address, the view and the filters of the last
  // visit are restored (the day is not: it always opens on today). A shared link keeps its own.
  useEffect(() => {
    const saved = readPrefs();
    const patch: Partial<Search> = {};
    if (!search.view) {
      const view = saved.view ?? (defaultView !== CalendarView.Month ? defaultView : undefined);
      if (view) patch.view = view;
    }
    if (search.types === undefined && saved.types !== undefined) patch.types = saved.types;
    if (search.hideDone === undefined && saved.hideDone) patch.hideDone = true;
    if (Object.keys(patch).length > 0) {
      void navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true });
    }
    // Only when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function go(next: Partial<Search>) {
    const merged = { ...search, ...next };
    if ("view" in next || "types" in next || "hideDone" in next) {
      writePrefs({ view: merged.view, types: merged.types, hideDone: merged.hideDone });
    }
    void navigate({ search: (previous) => ({ ...previous, ...next }), replace: true });
  }

  // The same keys as Google Calendar: t today, m/w/d/a the views, j/k or n/p next and previous, c create.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      if (opened || editing) return;
      const key = event.key.toLowerCase();
      if (key === "t") go({ date: undefined });
      else if (key === "j" || key === "n") go({ date: shift(view, anchor, 1) });
      else if (key === "k" || key === "p") go({ date: shift(view, anchor, -1) });
      else if (key === "c" && canManage) setEditing({ date: anchor });
      else if (viewKeys[key]) go({ view: viewKeys[key] });
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `go` only depends on `navigate`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, anchor, canManage, opened, editing]);

  const visible = (events: CalendarEvent[]) =>
    events.filter(
      (event) =>
        activeGroups.has(eventKinds[event.kind].group) &&
        !(
          search.hideDone &&
          (event.status === EventStatus.Done || event.status === EventStatus.Cancelled)
        ),
    );
  const events = query.data?.ok ? visible(query.data.period.events) : [];
  const late = lateQuery.data?.ok
    ? visible(lateQuery.data.period.events.filter((event) => event.overdue))
    : [];

  function toggleGroup(group: FilterGroup) {
    const next = new Set(activeGroups);
    if (next.has(group)) next.delete(group);
    else next.add(group);
    go({ types: next.size === GROUPS.length ? undefined : [...next].join(",") });
  }

  const filters = {
    active: activeGroups,
    hideDone: search.hideDone === true,
    onToggle: toggleGroup,
    onHideDone: (hide: boolean) => go({ hideDone: hide ? true : undefined }),
  };
  const create = canManage
    ? (date: string, time?: string) => setEditing({ date, ...(time ? { time } : {}) })
    : undefined;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Calendário"
        description="Entregas, feiras, vencimentos, chegadas de material e compromissos, num só lugar."
        breadcrumbs={[{ label: "Calendário" }]}
        actions={
          canManage ? (
            <Button
              type="button"
              className="lg:hidden"
              onClick={() => setEditing({ date: anchor })}
            >
              <Plus aria-hidden="true" />
              Criar
            </Button>
          ) : null
        }
      />

      <div className="flex gap-6">
        <CalendarSidebar
          anchor={anchor}
          onSelect={(day) => go({ date: day })}
          onCreate={canManage ? () => setEditing({ date: anchor }) : undefined}
          filters={filters}
        />

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => go({ date: undefined })}>
              Hoje
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Período anterior"
              onClick={() => go({ date: shift(view, anchor, -1) })}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Período seguinte"
              onClick={() => go({ date: shift(view, anchor, 1) })}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
            <h2 className="mr-auto heading-card text-foreground" aria-live="polite">
              {periodTitle(view, anchor)}
            </h2>

            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" className="lg:hidden">
                  <SlidersHorizontal aria-hidden="true" />
                  Filtros
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64">
                <CalendarFilters {...filters} />
              </PopoverContent>
            </Popover>

            <Select value={view} onValueChange={(value) => go({ view: value as CalendarView })}>
              <SelectTrigger className="w-40" aria-label="Vista do calendário">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {VIEWS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {viewLabels[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {query.isLoading ? (
            <ListSkeleton rows={4} height="h-24" />
          ) : !query.data?.ok ? (
            <EmptyState
              title="Não foi possível carregar o calendário"
              description={query.data?.message ?? "Tente novamente."}
              action={<Button onClick={() => void query.refetch()}>Tentar novamente</Button>}
            />
          ) : (
            <div
              aria-busy={query.isFetching}
              className={query.isFetching ? "opacity-80 transition-opacity" : "transition-opacity"}
            >
              {query.data.period.truncated ? (
                <p
                  className="mb-3 rounded-xl border border-border bg-accent p-3 text-sm text-foreground"
                  role="note"
                >
                  Há mais eventos do que os mostrados ({query.data.period.total}). Escolha um
                  período mais curto ou filtre por tipo.
                </p>
              ) : null}
              {view === CalendarView.Month ? (
                <MonthGrid
                  from={from}
                  to={to}
                  anchor={anchor}
                  today={today}
                  events={events}
                  onOpen={setOpened}
                  onOpenDay={(day) => go({ view: "day", date: day })}
                  onCreate={create ? (day) => create(day) : undefined}
                />
              ) : view === CalendarView.Agenda ? (
                <AgendaList
                  from={from}
                  to={to}
                  today={today}
                  events={events}
                  late={late}
                  onOpen={setOpened}
                />
              ) : (
                <TimeGrid
                  days={eachDay(from, to)}
                  today={today}
                  events={events}
                  onOpen={setOpened}
                  onOpenDay={(day) => go({ view: "day", date: day })}
                  onCreate={create}
                />
              )}
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            As entradas automáticas só se leem aqui: para mudar uma data, abra a encomenda, a feira
            ou a compra. Atalhos: T hoje · M mês · W semana · D dia · A programação · J / K seguinte
            e anterior{canManage ? " · C criar" : ""}.
          </p>
        </div>
      </div>

      {opened ? (
        <EventDialog
          event={opened}
          canManage={canManage}
          onClose={() => setOpened(null)}
          onEdit={(id) => setEditing({ id, date: anchor })}
        />
      ) : null}
      {editing ? (
        <EntryDialog
          entryId={editing.id}
          initialDate={editing.date}
          initialTime={editing.time}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
