import { Bucket } from "@/lib/erp/reports/types";
import { LOCALE } from "@/lib/shared/format";

const TIME_ZONE = "Europe/Lisbon";

/** Today's date in Lisbon as YYYY-MM-DD (en-CA formats dates that way). */
export const todayLisbon = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

const pad = (value: number) => String(value).padStart(2, "0");
const iso = (date: Date) =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
const parse = (value: string) => new Date(`${value}T00:00:00Z`);

export type Preset = {
  key: string;
  label: string;
  range: (today: string) => { from: string; to: string };
};

/** This month up to today: the period a report opens on. */
export const thisMonth = (today: string) => ({ from: `${today.slice(0, 8)}01`, to: today });

export const presets: Preset[] = [
  {
    key: "month",
    label: "Este mês",
    range: thisMonth,
  },
  {
    key: "last-month",
    label: "Mês anterior",
    range: (today) => {
      const first = parse(`${today.slice(0, 8)}01`);
      const prevStart = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - 1, 1));
      const prevEnd = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 0));
      return { from: iso(prevStart), to: iso(prevEnd) };
    },
  },
  {
    key: "30",
    label: "Últimos 30 dias",
    range: (today) => {
      const end = parse(today);
      return { from: iso(new Date(end.getTime() - 29 * 86_400_000)), to: today };
    },
  },
  {
    key: "year",
    label: "Este ano",
    range: (today) => ({ from: `${today.slice(0, 4)}-01-01`, to: today }),
  },
];

export const bucketLabel = (bucket: string, size: "day" | "week" | "month") => {
  const date = parse(bucket);
  if (size === Bucket.Month) {
    return new Intl.DateTimeFormat(LOCALE, {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    }).format(date);
  }
  return new Intl.DateTimeFormat(LOCALE, {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  }).format(date);
};
