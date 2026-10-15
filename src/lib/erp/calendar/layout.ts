import { addDays, daysBetween } from "@/lib/erp/calendar/dates";
import { lastDay, type CalendarEvent } from "@/lib/erp/calendar/types";

/**
 * Where events go on the screen. Pure functions (no React), so the rules can be checked on
 * their own: a week of bars that cross days, and the blocks of a day by the hour.
 */

/** An event that fills the day (or several): no time, or it lasts more than one day. */
export const isBar = (event: CalendarEvent) =>
  !event.startTime || (event.endsOn !== null && event.endsOn !== event.startsOn);

export type WeekSegment = {
  event: CalendarEvent;
  /** 0 = Monday … 6 = Sunday: the first day of the segment inside the week. */
  col: number;
  span: number;
  /** The event started before this week / goes on after it. */
  fromLeft: boolean;
  toRight: boolean;
  /** A bar, or a timed event of a single day (shown as a dot with its time). */
  bar: boolean;
  lane: number;
};

/**
 * The pieces of the events that fall in a week, each on a lane so that none overlaps another.
 * Bars come first (longest first), then the timed events of each day.
 */
export const weekSegments = (events: CalendarEvent[], weekStart: string): WeekSegment[] => {
  const weekEnd = addDays(weekStart, 6);
  const segments: Omit<WeekSegment, "lane">[] = [];

  for (const event of events) {
    const end = lastDay(event);
    if (event.startsOn > weekEnd || end < weekStart) continue;
    const from = event.startsOn < weekStart ? weekStart : event.startsOn;
    const to = end > weekEnd ? weekEnd : end;
    segments.push({
      event,
      col: daysBetween(weekStart, from),
      span: daysBetween(from, to) + 1,
      fromLeft: event.startsOn < weekStart,
      toRight: end > weekEnd,
      bar: isBar(event),
    });
  }

  segments.sort(
    (a, b) =>
      Number(b.bar) - Number(a.bar) ||
      (a.bar && b.bar ? b.span - a.span : 0) ||
      a.col - b.col ||
      (a.event.startTime ?? "").localeCompare(b.event.startTime ?? "") ||
      a.event.title.localeCompare(b.event.title, "pt"),
  );

  const lanes: boolean[][] = [];
  return segments.map((segment) => {
    let lane = 0;
    for (; ; lane += 1) {
      const used = (lanes[lane] ??= Array.from({ length: 7 }, () => false));
      if (used.slice(segment.col, segment.col + segment.span).every((taken) => !taken)) {
        used.fill(true, segment.col, segment.col + segment.span);
        break;
      }
    }
    return { ...segment, lane };
  });
};

export const MINUTES_IN_DAY = 24 * 60;

export const minutesOf = (time: string) => {
  const [hours, minutes] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
};

export type TimedBlock = {
  event: CalendarEvent;
  /** Minutes from midnight. */
  start: number;
  end: number;
  /** Side-by-side position among the events that overlap it. */
  lane: number;
  lanes: number;
};

/** An event without an end lasts an hour; nothing goes past midnight. */
const DEFAULT_LENGTH = 60;
const MIN_LENGTH = 25;

/** The timed events of one day, placed side by side when they overlap. */
export const layoutTimed = (events: CalendarEvent[]): TimedBlock[] => {
  const blocks = events
    .filter((event) => event.startTime && !isBar(event))
    .map((event) => {
      const start = minutesOf(event.startTime as string);
      const asked = event.endTime ? minutesOf(event.endTime) : start + DEFAULT_LENGTH;
      const end = Math.min(Math.max(asked, start + MIN_LENGTH), MINUTES_IN_DAY);
      return { event, start, end, lane: 0, lanes: 1 };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  let cluster: TimedBlock[] = [];
  let clusterEnd = -1;
  let laneEnds: number[] = [];
  const close = () => {
    for (const block of cluster) block.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };

  for (const block of blocks) {
    if (block.start >= clusterEnd) {
      close();
      clusterEnd = -1;
    }
    let lane = laneEnds.findIndex((end) => end <= block.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = block.end;
    block.lane = lane;
    cluster.push(block);
    clusterEnd = Math.max(clusterEnd, block.end);
  }
  close();
  return blocks;
};

/** "09:30" for a number of minutes. */
export const timeOf = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
