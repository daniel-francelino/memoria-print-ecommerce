import { CircleAlert } from "lucide-react";

import { eventKinds } from "@/components/erp/calendar/event-kinds";
import { Badge } from "@/components/shared/ui/badge";
import { eventStatusLabels, type CalendarEvent, EventStatus } from "@/lib/erp/calendar/types";

/** The accessible description of an event: what, when, and its state. */
export const eventLabel = (event: CalendarEvent) =>
  [
    eventKinds[event.kind].label,
    event.title,
    event.startTime ? `às ${event.startTime}` : null,
    event.overdue ? "em atraso" : eventStatusLabels[event.status].toLowerCase(),
  ]
    .filter(Boolean)
    .join(", ");

const finishedOf = (event: CalendarEvent) =>
  event.status === EventStatus.Done || event.status === EventStatus.Cancelled;

/** Filled in the colour of its kind; "to be confirmed" ones are outlined and dashed instead. */
const barLook = (event: CalendarEvent) => {
  const kind = eventKinds[event.kind];
  return event.status === EventStatus.Tentative
    ? `${kind.className} border border-dashed`
    : kind.solid;
};

/**
 * A bar across one or more days (an event without a time, or one that lasts days), like the
 * all-day events of Google Calendar. The sides stay square where it goes on to another week.
 */
export function EventBar({
  event,
  onOpen,
  fromLeft = false,
  toRight = false,
}: {
  event: CalendarEvent;
  onOpen: (event: CalendarEvent) => void;
  fromLeft?: boolean;
  toRight?: boolean;
}) {
  const Icon = event.overdue ? CircleAlert : null;
  return (
    <button
      type="button"
      onClick={(click) => {
        click.stopPropagation();
        onOpen(event);
      }}
      aria-label={eventLabel(event)}
      title={event.subtitle ? `${event.title} · ${event.subtitle}` : event.title}
      className={`relative z-10 flex h-[1.3rem] pointer-coarse:h-6 w-full min-w-0 items-center gap-1 px-1.5 text-left text-xs font-medium transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-1 ${barLook(event)} ${
        fromLeft ? "rounded-l-none" : "rounded-l-md"
      } ${toRight ? "rounded-r-none" : "rounded-r-md"} ${finishedOf(event) ? "opacity-60" : ""}`}
    >
      {Icon ? <Icon className="size-3 shrink-0" aria-hidden="true" /> : null}
      <span className={`truncate ${event.status === EventStatus.Cancelled ? "line-through" : ""}`}>
        {event.title}
      </span>
    </button>
  );
}

/** A timed event of a month cell: the colour as a dot, then the time and the title. */
export function EventDot({
  event,
  onOpen,
}: {
  event: CalendarEvent;
  onOpen: (event: CalendarEvent) => void;
}) {
  const kind = eventKinds[event.kind];
  return (
    <button
      type="button"
      onClick={(click) => {
        click.stopPropagation();
        onOpen(event);
      }}
      aria-label={eventLabel(event)}
      title={event.subtitle ? `${event.title} · ${event.subtitle}` : event.title}
      className={`relative z-10 flex h-[1.3rem] pointer-coarse:h-6 w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 ${
        finishedOf(event) ? "opacity-60" : ""
      }`}
    >
      <span className={`size-2 shrink-0 rounded-full ${kind.dot}`} aria-hidden="true" />
      {event.startTime ? (
        <span className="shrink-0 text-muted-foreground">{event.startTime}</span>
      ) : null}
      <span
        className={`truncate font-medium ${event.status === EventStatus.Cancelled ? "line-through" : ""}`}
      >
        {event.title}
      </span>
    </button>
  );
}

/** An event as a full-width row (lists and the "more" popover): kind, time, title, details, state. */
export function EventRow({
  event,
  onOpen,
}: {
  event: CalendarEvent;
  onOpen: (event: CalendarEvent) => void;
}) {
  const kind = eventKinds[event.kind];
  const Icon = kind.icon;
  return (
    <button
      type="button"
      onClick={() => onOpen(event)}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-1 ${
        finishedOf(event) ? "opacity-60" : ""
      }`}
    >
      <span className={`size-3 shrink-0 rounded-full ${kind.dot}`} aria-hidden="true" />
      <span className="w-24 shrink-0 text-xs text-muted-foreground">
        {event.startTime
          ? `${event.startTime}${event.endTime ? `–${event.endTime}` : ""}`
          : event.endsOn && event.endsOn !== event.startsOn
            ? "Vários dias"
            : "O dia todo"}
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={`block truncate font-medium text-foreground ${event.status === EventStatus.Cancelled ? "line-through" : ""}`}
        >
          {event.title}
        </span>
        <span className="flex items-center gap-1 truncate text-xs text-muted-foreground">
          <Icon className="size-3 shrink-0" aria-hidden="true" />
          {kind.label}
          {event.subtitle ? ` · ${event.subtitle}` : ""}
          {event.owner ? ` · ${event.owner}` : ""}
        </span>
      </span>
      {event.overdue ? (
        <Badge
          variant="outline"
          className="shrink-0 gap-1 border-terracota/50 bg-background text-terracota-escura"
        >
          <CircleAlert className="size-3" aria-hidden="true" />
          Em atraso
        </Badge>
      ) : event.status !== EventStatus.Planned ? (
        <Badge variant="outline" className="shrink-0 bg-background text-foreground">
          {eventStatusLabels[event.status]}
        </Badge>
      ) : null}
    </button>
  );
}
