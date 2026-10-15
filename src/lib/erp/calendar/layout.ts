import { addDays, daysBetween } from "@/lib/erp/calendar/dates";
import { lastDay, type CalendarEvent } from "@/lib/erp/calendar/types";

export const isBar = (event: CalendarEvent) =>
  !event.startTime || (event.endsOn !== null && event.endsOn !== event.startsOn);

export type WeekSegment = {
  event: CalendarEvent;
  col: number;
  span: number;
  fromLeft: boolean;
  toRight: boolean;
  bar: boolean;
  lane: number;
};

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
  start: number;
  end: number;
  lane: number;
  lanes: number;
};

const DEFAULT_LENGTH = 60;
const MIN_LENGTH = 25;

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

export const timeOf = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
