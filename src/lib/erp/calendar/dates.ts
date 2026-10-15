import type { ValueOf } from "@/lib/shared/enums";
import { LOCALE } from "@/lib/shared/format";

/**
 * Date arithmetic on plain `YYYY-MM-DD` strings (the calendar works with local dates, never with
 * instants, so a clock change cannot move an event to another day).
 */
const DAY = 86_400_000;

const parse = (value: string) => new Date(`${value}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

export const addDays = (value: string, days: number) =>
  iso(new Date(parse(value).getTime() + days * DAY));

export const addMonths = (value: string, months: number) => {
  const date = parse(value);
  const day = date.getUTCDate();
  const moved = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(moved.getUTCFullYear(), moved.getUTCMonth() + 1, 0)).getUTCDate();
  moved.setUTCDate(Math.min(day, last));
  return iso(moved);
};

/** Monday = 0 … Sunday = 6. */
export const weekdayIndex = (value: string) => (parse(value).getUTCDay() + 6) % 7;

export const startOfWeek = (value: string) => addDays(value, -weekdayIndex(value));
export const endOfWeek = (value: string) => addDays(startOfWeek(value), 6);

export const startOfMonth = (value: string) => `${value.slice(0, 8)}01`;
export const endOfMonth = (value: string) => addDays(addMonths(startOfMonth(value), 1), -1);

export const daysBetween = (from: string, to: string) =>
  Math.round((parse(to).getTime() - parse(from).getTime()) / DAY);

/** The days from `from` to `to`, both included. */
export const eachDay = (from: string, to: string) =>
  Array.from({ length: daysBetween(from, to) + 1 }, (_, index) => addDays(from, index));

export const CalendarView = {
  Month: "month",
  Week: "week",
  Day: "day",
  Agenda: "agenda",
} as const;
export type CalendarView = ValueOf<typeof CalendarView>;
export const AGENDA_DAYS = 30;

/** The dates the grid of a view shows (the month view includes the days of the neighbour months). */
export const rangeOf = (view: CalendarView, anchor: string) => {
  switch (view) {
    case "month":
      return { from: startOfWeek(startOfMonth(anchor)), to: endOfWeek(endOfMonth(anchor)) };
    case "week":
      return { from: startOfWeek(anchor), to: endOfWeek(anchor) };
    case "day":
      return { from: anchor, to: anchor };
    case "agenda":
      return { from: anchor, to: addDays(anchor, AGENDA_DAYS - 1) };
  }
};

/** Previous or next period of a view. */
export const shift = (view: CalendarView, anchor: string, direction: 1 | -1) => {
  switch (view) {
    case "month":
      return addMonths(startOfMonth(anchor), direction);
    case "week":
      return addDays(anchor, 7 * direction);
    case "day":
      return addDays(anchor, direction);
    case "agenda":
      return addDays(anchor, AGENDA_DAYS * direction);
  }
};

const longDay = new Intl.DateTimeFormat(LOCALE, {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const monthYear = new Intl.DateTimeFormat(LOCALE, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const shortDay = new Intl.DateTimeFormat(LOCALE, {
  weekday: "short",
  day: "numeric",
  timeZone: "UTC",
});
const dayMonth = new Intl.DateTimeFormat(LOCALE, {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export const formatLongDay = (value: string) => longDay.format(parse(value));
export const formatMonthYear = (value: string) => monthYear.format(parse(value));
export const formatShortDay = (value: string) => shortDay.format(parse(value));
export const formatDayMonth = (value: string) => dayMonth.format(parse(value));

export const weekdayNames = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"] as const;

/** The title of the period shown, per view. */
export const periodTitle = (view: CalendarView, anchor: string) => {
  const { from, to } = rangeOf(view, anchor);
  switch (view) {
    case "month": {
      const text = formatMonthYear(anchor);
      return text.charAt(0).toUpperCase() + text.slice(1);
    }
    case "day": {
      const text = formatLongDay(anchor);
      return text.charAt(0).toUpperCase() + text.slice(1);
    }
    case "week":
    case "agenda":
      return `${formatDayMonth(from)} a ${formatDayMonth(to)}`;
  }
};

/** "09:30:00" → "09:30". */
export const shortTime = (value: string | null) => (value ? value.slice(0, 5) : null);
