import { Bucket } from "@/lib/reports/types";

const rtf = new Intl.RelativeTimeFormat("pt-PT", { numeric: "auto" });
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "há 5 minutos", "ontem", or the date when older than a week. */
export const formatWhen = (iso: string, now = Date.now()) => {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);

  if (abs < MINUTE) return "agora mesmo";
  if (abs < HOUR) return rtf.format(Math.round(diff / MINUTE), "minute");
  if (abs < DAY) return rtf.format(Math.round(diff / HOUR), "hour");
  if (abs < 7 * DAY) return rtf.format(Math.round(diff / DAY), Bucket.Day);
  return new Date(iso).toLocaleDateString("pt-PT", { day: "numeric", month: "short" });
};

/** Group heading for a list sorted by date. */
export const dayGroup = (iso: string, now = new Date()) => {
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((start(now).getTime() - start(new Date(iso)).getTime()) / DAY);

  if (days <= 0) return "Hoje";
  if (days === 1) return "Ontem";
  return "Mais antigas";
};

/** "3, 0" -> [3, 0]; empty -> null; invalid -> undefined. */
export const parseLeadDays = (text: string) => {
  const parts = text
    .split(/[,\s;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const days = parts.map(Number);
  const valid = days.every((day) => Number.isInteger(day) && day >= 0 && day <= 60);
  return valid && days.length <= 5 ? days : undefined;
};
