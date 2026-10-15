import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { EventBar } from "@/components/erp/calendar/event-bar";
import { eventKinds } from "@/components/erp/calendar/event-kinds";
import { formatLongDay, startOfWeek, weekdayIndex, weekdayNames } from "@/lib/erp/calendar/dates";
import { MINUTES_IN_DAY, layoutTimed, timeOf, weekSegments } from "@/lib/erp/calendar/layout";
import { coversDay, type CalendarEvent, EventStatus } from "@/lib/erp/calendar/types";
import { LOCALE } from "@/lib/shared/format";

/** Height of one hour, in pixels. */
const HOUR = 52;
const GUTTER = "3.25rem";

type Open = (event: CalendarEvent) => void;

const nowMinutes = () => {
  const parts = new Intl.DateTimeFormat(LOCALE, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Europe/Lisbon",
  }).formatToParts(new Date());
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
};

/**
 * A week or a day by the hour, like Google Calendar: the all-day events on top, then the hours
 * with each timed event as a block (side by side when they overlap), and a line for the time now.
 * Clicking a free slot creates an appointment at that time.
 */
export function TimeGrid({
  days,
  today,
  events,
  onOpen,
  onOpenDay,
  onCreate,
}: {
  /** The days shown: seven for a week, one for a day. */
  days: string[];
  today: string;
  events: CalendarEvent[];
  onOpen: Open;
  onOpenDay: (day: string) => void;
  onCreate?: ((day: string, time: string) => void) | undefined;
}) {
  const [now, setNow] = useState(nowMinutes);
  const scroller = useRef<HTMLDivElement>(null);
  const first = days[0] as string;

  useEffect(() => {
    const id = window.setInterval(() => setNow(nowMinutes()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Start the view around the working day (or the time now, when today is in sight).
  useEffect(() => {
    const target = days.includes(today) ? Math.max(now / 60 - 2, 0) : 7;
    if (scroller.current) scroller.current.scrollTop = target * HOUR;
    // Only when the days shown change, not every minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, days.length]);

  const columns = `${GUTTER} repeat(${days.length}, minmax(0, 1fr))`;

  // The bars of the all-day strip, placed like in the month view.
  const bars = useMemo(() => {
    const segments = weekSegments(events, startOfWeek(first)).filter((segment) => segment.bar);
    if (days.length === 7) return segments;
    const day = first;
    return segments
      .filter((segment) => coversDay(segment.event, day))
      .map((segment, lane) => ({ ...segment, col: 0, span: 1, lane }));
  }, [events, first, days.length]);
  const lanes = bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0);

  function createAt(day: string, click: MouseEvent<HTMLDivElement>) {
    if (!onCreate) return;
    const box = click.currentTarget.getBoundingClientRect();
    const minutes = Math.floor(((click.clientY - box.top) / HOUR) * 2) * 30;
    onCreate(day, timeOf(Math.min(Math.max(minutes, 0), MINUTES_IN_DAY - 30)));
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      {/* The days. */}
      <div className="grid border-b border-border" style={{ gridTemplateColumns: columns }}>
        <div />
        {days.map((day) => (
          <div key={day} className="py-2 text-center">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {weekdayNames[weekdayIndex(day)]}
            </p>
            <button
              type="button"
              onClick={() => onOpenDay(day)}
              aria-label={`Abrir ${formatLongDay(day)}`}
              className={`mx-auto flex size-9 items-center justify-center rounded-full text-lg hover:bg-accent focus-visible:outline-2 ${
                day === today
                  ? "bg-primary font-semibold text-primary-foreground hover:bg-primary"
                  : "text-foreground"
              }`}
            >
              {Number(day.slice(8))}
            </button>
          </div>
        ))}
      </div>

      {/* What lasts all day. */}
      {lanes > 0 ? (
        <div
          className="grid border-b border-border py-1"
          style={{
            gridTemplateColumns: columns,
            gridTemplateRows: `repeat(${lanes}, 1.4rem)`,
          }}
        >
          <div
            className="row-span-full pr-2 text-right text-xs text-muted-foreground"
            style={{ gridColumn: 1, gridRow: "1 / -1" }}
          >
            dia todo
          </div>
          {bars.map((segment) => (
            <div
              key={`${segment.event.id}-${segment.col}`}
              className="min-w-0 px-0.5"
              style={{
                gridColumn: `${segment.col + 2} / span ${segment.span}`,
                gridRow: segment.lane + 1,
              }}
            >
              <EventBar
                event={segment.event}
                onOpen={onOpen}
                fromLeft={segment.fromLeft}
                toRight={segment.toRight}
              />
            </div>
          ))}
        </div>
      ) : null}

      {/* The hours. */}
      <div
        ref={scroller}
        className="max-h-[calc(100vh-20rem)] min-h-[26rem] overflow-y-auto"
        role="grid"
        aria-label={days.length === 1 ? "Horas do dia" : "Horas da semana"}
      >
        <div className="relative grid" style={{ gridTemplateColumns: columns, height: 24 * HOUR }}>
          <div className="relative" aria-hidden="true">
            {Array.from({ length: 23 }, (_, index) => (
              <span
                key={index}
                className="absolute right-2 -translate-y-1/2 text-xs text-muted-foreground"
                style={{ top: (index + 1) * HOUR }}
              >
                {timeOf((index + 1) * 60)}
              </span>
            ))}
          </div>

          {days.map((day) => {
            const blocks = layoutTimed(events.filter((event) => coversDay(event, day)));
            return (
              <div
                key={day}
                role="gridcell"
                aria-label={formatLongDay(day)}
                className={`relative border-l border-border ${onCreate ? "cursor-cell" : ""} ${
                  day === today ? "bg-primary/5" : ""
                }`}
                onClick={(click) => createAt(day, click)}
              >
                {Array.from({ length: 24 }, (_, index) => (
                  <div
                    key={index}
                    className="pointer-events-none absolute inset-x-0 border-t border-border/70"
                    style={{ top: index * HOUR }}
                  />
                ))}

                {blocks.map((block) => {
                  const kind = eventKinds[block.event.kind];
                  const height = Math.max(((block.end - block.start) / 60) * HOUR - 2, 18);
                  const finished =
                    block.event.status === EventStatus.Done ||
                    block.event.status === EventStatus.Cancelled;
                  return (
                    <button
                      key={block.event.id}
                      type="button"
                      onClick={(click) => {
                        click.stopPropagation();
                        onOpen(block.event);
                      }}
                      title={`${block.event.title}${block.event.subtitle ? ` · ${block.event.subtitle}` : ""}`}
                      className={`absolute z-10 overflow-hidden rounded-md px-1.5 py-0.5 text-left text-xs transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-1 ${kind.solid} ${
                        finished ? "opacity-60" : ""
                      } ${block.event.overdue ? "ring-2 ring-terracota-escura" : ""}`}
                      style={{
                        top: (block.start / 60) * HOUR + 1,
                        height,
                        left: `calc(${(block.lane / block.lanes) * 100}% + 2px)`,
                        width: `calc(${100 / block.lanes}% - 4px)`,
                      }}
                    >
                      <span
                        className={`block truncate font-medium ${block.event.status === EventStatus.Cancelled ? "line-through" : ""}`}
                      >
                        {block.event.title}
                      </span>
                      {height >= 34 ? (
                        <span className="block truncate opacity-90">
                          {timeOf(block.start)}–{timeOf(block.end)}
                        </span>
                      ) : null}
                    </button>
                  );
                })}

                {day === today ? (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                    style={{ top: (now / 60) * HOUR }}
                    aria-hidden="true"
                  >
                    <span className="-ml-1 size-2.5 rounded-full bg-terracota" />
                    <span className="h-0.5 flex-1 bg-terracota" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
