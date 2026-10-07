export type EventKind =
  | "order_due"
  | "order_task"
  | "fair"
  | "fair_setup"
  | "fair_deadline"
  | "fair_task"
  | "installment"
  | "purchase_arrival"
  | "appointment";

export type EventStatus = "planned" | "done" | "cancelled" | "tentative";

export const eventStatusLabels: Record<EventStatus, string> = {
  planned: "Planeado",
  done: "Concluído",
  cancelled: "Cancelado",
  tentative: "Por confirmar",
};

export type CalendarEvent = {
  /** Stable: kind and source record. */
  id: string;
  kind: EventKind;
  title: string;
  subtitle: string | null;
  startsOn: string;
  endsOn: string | null;
  startTime: string | null;
  endTime: string | null;
  status: EventStatus;
  overdue: boolean;
  /** Where the record lives; free appointments have none. */
  link: string | null;
  owner: string | null;
  visibility: "personal" | "team" | null;
};

export type CalendarEntry = {
  id: string;
  title: string;
  description: string | null;
  startsOn: string;
  endsOn: string | null;
  startTime: string | null;
  endTime: string | null;
  visibility: "personal" | "team";
  assigneeId: string | null;
  remindDays: number | null;
};

export type CalendarPeriod = {
  events: CalendarEvent[];
  total: number;
  truncated: boolean;
  generatedAt: string;
};

/** The last day of an event (a one-day event ends the day it starts). */
export const lastDay = (event: Pick<CalendarEvent, "startsOn" | "endsOn">) =>
  event.endsOn ?? event.startsOn;

/** The event covers the day. */
export const coversDay = (event: Pick<CalendarEvent, "startsOn" | "endsOn">, day: string) =>
  event.startsOn <= day && lastDay(event) >= day;
