import { EventRow } from "@/components/erp/calendar/event-bar";
import { eachDay, formatMonthYear, weekdayIndex, weekdayNames } from "@/lib/erp/calendar/dates";
import { coversDay, type CalendarEvent } from "@/lib/erp/calendar/types";
import { SectionCard } from "@/components/shared/admin/section-card";

type Open = (event: CalendarEvent) => void;

const ofDay = (events: CalendarEvent[], day: string) =>
  events
    .filter((event) => coversDay(event, day))
    .sort(
      (a, b) =>
        (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
        a.title.localeCompare(b.title, "pt"),
    );

/**
 * The schedule view of Google Calendar: only the days that have something, each with its date on
 * the left. What is late comes first, so nothing overdue is hidden by the period shown.
 */
export function AgendaList({
  from,
  to,
  today,
  events,
  late,
  onOpen,
}: {
  from: string;
  to: string;
  today: string;
  events: CalendarEvent[];
  late: CalendarEvent[];
  onOpen: Open;
}) {
  const days = eachDay(from, to).filter((day) => ofDay(events, day).length > 0);
  let month = "";

  return (
    <SectionCard padding="xs" as="div" className="space-y-4 sm:p-4">
      {late.length > 0 ? (
        <section aria-labelledby="agenda-late" className="space-y-1">
          <h3 id="agenda-late" className="px-3 font-display text-lg text-terracota-escura">
            Em atraso
          </h3>
          <ul>
            {late.map((event) => (
              <li key={event.id}>
                <EventRow event={event} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {days.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Nada marcado neste período.
        </p>
      ) : (
        days.map((day) => {
          const heading = formatMonthYear(day);
          const showMonth = heading !== month;
          month = heading;
          return (
            <section key={day} aria-label={day} className="space-y-1">
              {showMonth ? (
                <h3 className="px-3 pt-2 font-display text-lg capitalize text-foreground">
                  {heading}
                </h3>
              ) : null}
              <div className="flex gap-3 border-t border-border pt-2">
                <div className="w-16 shrink-0 text-center">
                  <p className="text-2xs font-medium uppercase text-muted-foreground">
                    {weekdayNames[weekdayIndex(day)]}
                  </p>
                  <p
                    className={`mx-auto flex size-9 items-center justify-center rounded-full text-lg ${
                      day === today
                        ? "bg-primary font-semibold text-primary-foreground"
                        : "text-foreground"
                    }`}
                  >
                    {Number(day.slice(8))}
                  </p>
                </div>
                <ul className="min-w-0 flex-1">
                  {ofDay(events, day).map((event) => (
                    <li key={event.id}>
                      <EventRow event={event} onOpen={onOpen} />
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          );
        })
      )}
    </SectionCard>
  );
}
