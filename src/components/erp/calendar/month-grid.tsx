import { useMemo } from "react";

import { EventBar, EventDot, EventRow } from "@/components/erp/calendar/event-bar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shared/ui/popover";
import { eachDay, formatDayMonth, formatLongDay, weekdayNames } from "@/lib/erp/calendar/dates";
import { weekSegments } from "@/lib/erp/calendar/layout";
import { coversDay, type CalendarEvent } from "@/lib/erp/calendar/types";

/** Lanes of events shown in a week before "+ N more"; each lane is one line high. */
const MAX_LANES = 3;

type Open = (event: CalendarEvent) => void;

/**
 * A month as weeks of days, like Google Calendar: events without a time are bars that cross the
 * days they last, timed ones are a dot with the time, and what does not fit becomes "+ N more".
 * Clicking an empty day creates an appointment there.
 */
export function MonthGrid({
  from,
  to,
  anchor,
  today,
  events,
  onOpen,
  onOpenDay,
  onCreate,
}: {
  from: string;
  to: string;
  anchor: string;
  today: string;
  events: CalendarEvent[];
  onOpen: Open;
  onOpenDay: (day: string) => void;
  /** Absent when the person cannot create appointments. */
  onCreate?: ((day: string) => void) | undefined;
}) {
  const days = eachDay(from, to);
  const weeks = Array.from({ length: days.length / 7 }, (_, index) =>
    days.slice(index * 7, index * 7 + 7),
  );

  return (
    <div
      role="grid"
      aria-label="Calendário do mês"
      className="overflow-hidden rounded-2xl border border-border bg-card"
    >
      <div
        role="row"
        className="grid grid-cols-7 border-b border-border text-center text-xs font-medium uppercase tracking-wide text-muted-foreground"
      >
        {weekdayNames.map((name) => (
          <div key={name} role="columnheader" className="py-2">
            {name}
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <WeekRow
          key={week[0]}
          week={week}
          anchor={anchor}
          today={today}
          events={events}
          onOpen={onOpen}
          onOpenDay={onOpenDay}
          onCreate={onCreate}
        />
      ))}
    </div>
  );
}

function WeekRow({
  week,
  anchor,
  today,
  events,
  onOpen,
  onOpenDay,
  onCreate,
}: {
  week: string[];
  anchor: string;
  today: string;
  events: CalendarEvent[];
  onOpen: Open;
  onOpenDay: (day: string) => void;
  onCreate?: ((day: string) => void) | undefined;
}) {
  const start = week[0] as string;
  const segments = useMemo(() => weekSegments(events, start), [events, start]);
  const shown = segments.filter((segment) => segment.lane < MAX_LANES);

  // How many events of each day do not fit, to open them all from "+ N more".
  const hidden = week.map(
    (day) =>
      segments.filter((segment) => segment.lane >= MAX_LANES && coversDay(segment.event, day))
        .length,
  );

  return (
    <div
      role="row"
      className="relative grid grid-cols-7 border-b border-border last:border-b-0"
      style={{ gridTemplateRows: `1.8rem repeat(${MAX_LANES}, 1.4rem) 1.4rem` }}
    >
      {/* The cells: where a click creates something. */}
      <div className="absolute inset-0 grid grid-cols-7" aria-hidden={onCreate ? true : undefined}>
        {week.map((day) => {
          const outside = day.slice(0, 7) !== anchor.slice(0, 7);
          const className = `border-r border-border last:border-r-0 ${outside ? "bg-muted/30" : ""}`;
          return onCreate ? (
            <button
              key={day}
              type="button"
              tabIndex={-1}
              aria-label={`Criar compromisso em ${formatLongDay(day)}`}
              className={`${className} hover:bg-accent/40`}
              onClick={() => onCreate(day)}
            />
          ) : (
            <div key={day} className={className} />
          );
        })}
      </div>

      {week.map((day, col) => (
        <div
          key={day}
          role="gridcell"
          aria-label={`${formatLongDay(day)}`}
          className="pointer-events-none relative z-10 flex items-start justify-center pt-1"
          style={{ gridColumn: col + 1, gridRow: 1 }}
        >
          <button
            type="button"
            onClick={() => onOpenDay(day)}
            aria-label={`Abrir ${formatLongDay(day)}`}
            className={`pointer-events-auto flex h-6 min-w-6 pointer-coarse:h-9 pointer-coarse:min-w-9 items-center justify-center rounded-full px-1 text-xs hover:bg-accent focus-visible:outline-2 ${
              day === today
                ? "bg-primary font-semibold text-primary-foreground hover:bg-primary"
                : day.slice(0, 7) === anchor.slice(0, 7)
                  ? "text-foreground"
                  : "text-muted-foreground"
            }`}
          >
            {day.slice(8) === "01" ? formatDayMonth(day) : Number(day.slice(8))}
          </button>
        </div>
      ))}

      {shown.map((segment) => (
        <div
          key={`${segment.event.id}-${segment.col}`}
          className="relative z-10 min-w-0 px-0.5"
          style={{
            gridColumn: `${segment.col + 1} / span ${segment.span}`,
            gridRow: segment.lane + 2,
          }}
        >
          {segment.bar ? (
            <EventBar
              event={segment.event}
              onOpen={onOpen}
              fromLeft={segment.fromLeft}
              toRight={segment.toRight}
            />
          ) : (
            <EventDot event={segment.event} onOpen={onOpen} />
          )}
        </div>
      ))}

      {week.map((day, col) =>
        hidden[col] ? (
          <div
            key={`more-${day}`}
            className="relative z-10 px-1"
            style={{ gridColumn: col + 1, gridRow: MAX_LANES + 2 }}
          >
            <MoreEvents
              day={day}
              count={hidden[col] as number}
              events={events.filter((event) => coversDay(event, day))}
              onOpen={onOpen}
              onOpenDay={onOpenDay}
            />
          </div>
        ) : null,
      )}
    </div>
  );
}

/** "+ N more": a small list of the day's events. */
function MoreEvents({
  day,
  count,
  events,
  onOpen,
  onOpenDay,
}: {
  day: string;
  count: number;
  events: CalendarEvent[];
  onOpen: Open;
  onOpenDay: (day: string) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(click) => click.stopPropagation()}
          className="rounded-md px-1 text-xs font-medium text-muted-foreground underline-offset-2 hover:bg-accent hover:text-foreground"
        >
          + {count} mais
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="start">
        <div className="flex items-center justify-between px-2 pb-1">
          <p className="text-sm font-medium capitalize text-foreground">{formatLongDay(day)}</p>
          <button
            type="button"
            className="text-xs text-primary underline-offset-4 hover:underline"
            onClick={() => onOpenDay(day)}
          >
            Ver o dia
          </button>
        </div>
        <ul className="max-h-72 overflow-y-auto">
          {events.map((event) => (
            <li key={event.id}>
              <EventRow event={event} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
