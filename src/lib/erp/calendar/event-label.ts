import { eventKinds } from "@/components/erp/calendar/event-kinds";
import { eventStatusLabels } from "@/lib/erp/calendar/types";
import type { CalendarEvent } from "@/lib/erp/calendar/types";

export const eventLabel = (event: CalendarEvent) =>
  [
    eventKinds[event.kind].label,
    event.title,
    event.startTime ? `às ${event.startTime}` : null,
    event.overdue ? "em atraso" : eventStatusLabels[event.status].toLowerCase(),
  ]
    .filter(Boolean)
    .join(", ");
