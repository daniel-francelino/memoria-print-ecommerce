import type { ValueOf } from "@/lib/shared/enums";

export const CalendarVisibility = {
  Personal: "personal",
  Team: "team",
} as const;
export type CalendarVisibility = ValueOf<typeof CalendarVisibility>;

export const EventKind = {
  OrderDue: "order_due",
  OrderTask: "order_task",
  Fair: "fair",
  FairSetup: "fair_setup",
  FairDeadline: "fair_deadline",
  FairTask: "fair_task",
  Installment: "installment",
  PurchaseArrival: "purchase_arrival",
  Appointment: "appointment",
} as const;
export type EventKind = ValueOf<typeof EventKind>;

export const EventStatus = {
  Planned: "planned",
  Done: "done",
  Cancelled: "cancelled",
  Tentative: "tentative",
} as const;
export type EventStatus = ValueOf<typeof EventStatus>;

export const eventStatusLabels: Record<EventStatus, string> = {
  [EventStatus.Planned]: "Planeado",
  [EventStatus.Done]: "Concluído",
  [EventStatus.Cancelled]: "Cancelado",
  [EventStatus.Tentative]: "Por confirmar",
};

export type CalendarEvent = {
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
  link: string | null;
  owner: string | null;
  visibility: CalendarVisibility | null;
};

export type CalendarEntry = {
  id: string;
  title: string;
  description: string | null;
  startsOn: string;
  endsOn: string | null;
  startTime: string | null;
  endTime: string | null;
  visibility: CalendarVisibility;
  assigneeId: string | null;
  remindDays: number | null;
};

export type CalendarPeriod = {
  events: CalendarEvent[];
  total: number;
  truncated: boolean;
  generatedAt: string;
};

export const lastDay = (event: Pick<CalendarEvent, "startsOn" | "endsOn">) =>
  event.endsOn ?? event.startsOn;

export const coversDay = (event: Pick<CalendarEvent, "startsOn" | "endsOn">, day: string) =>
  event.startsOn <= day && lastDay(event) >= day;
