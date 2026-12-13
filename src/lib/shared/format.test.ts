import { describe, expect, it } from "vitest";
import {
  dayKeyOf,
  formatDateTime,
  formatDateTimeIn,
  formatDayIn,
  formatRelative,
  formatTimeIn,
} from "@/lib/shared/format";

const NOW = Date.parse("2026-06-15T12:00:00Z");
const LISBON = "Europe/Lisbon";
const SAO_PAULO = "America/Sao_Paulo";
const UTC = "UTC";
const JUST_NOW = "just now";
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

describe("formatDateTimeIn", () => {
  it("keeps the fixed pt-PT output of formatDateTime for Portuguese", () => {
    const value = "2026-06-15T09:30:00Z";
    expect(formatDateTimeIn(value, "pt", LISBON)).toBe(formatDateTime(value));
  });

  it("formats per language", () => {
    const value = "2026-06-15T09:30:00Z";
    expect(formatDateTimeIn(value, "en", UTC)).not.toBe(formatDateTimeIn(value, "pt", UTC));
    expect(formatDateTimeIn(value, "es", UTC)).toContain("jun");
  });

  it("renders the same instant with different hours and days per zone", () => {
    const value = "2026-06-15T23:30:00Z";
    expect(formatTimeIn(value, "pt", UTC)).toContain("23:30");
    expect(formatTimeIn(value, "pt", LISBON)).toContain("00:30");
    expect(formatTimeIn(value, "pt", SAO_PAULO)).toContain("20:30");
    expect(dayKeyOf(value, UTC)).toBe("2026-06-15");
    expect(dayKeyOf(value, LISBON)).toBe("2026-06-16");
    expect(dayKeyOf(value, SAO_PAULO)).toBe("2026-06-15");
    expect(formatDayIn(value, "en", LISBON)).not.toBe(formatDayIn(value, "en", SAO_PAULO));
    expect(formatDateTimeIn(value, "pt", LISBON)).not.toBe(formatDateTimeIn(value, "pt", UTC));
  });

  it("follows daylight saving time within the same zone", () => {
    expect(formatTimeIn("2026-01-15T12:00:00Z", "pt", LISBON)).toContain("12:00");
    expect(formatTimeIn("2026-07-15T12:00:00Z", "pt", LISBON)).toContain("13:00");
    expect(dayKeyOf("2026-03-29T00:30:00Z", LISBON)).toBe("2026-03-29");
    expect(dayKeyOf("2026-03-29T01:30:00Z", LISBON)).toBe("2026-03-29");
    expect(dayKeyOf("2026-10-25T23:30:00Z", LISBON)).toBe("2026-10-25");
  });
});

describe("formatRelative", () => {
  it("returns the just now text under one minute and for future dates", () => {
    expect(formatRelative(minutesAgo(0), "en", JUST_NOW, NOW)).toBe(JUST_NOW);
    expect(formatRelative(minutesAgo(-5), "en", JUST_NOW, NOW)).toBe(JUST_NOW);
  });

  it("uses minutes, hours and days", () => {
    expect(formatRelative(minutesAgo(5), "en", JUST_NOW, NOW)).toBe("5 minutes ago");
    expect(formatRelative(minutesAgo(180), "en", JUST_NOW, NOW)).toBe("3 hours ago");
    expect(formatRelative(minutesAgo(3 * 1440), "en", JUST_NOW, NOW)).toBe("3 days ago");
  });

  it("localises the unit text", () => {
    expect(formatRelative(minutesAgo(5), "pt", JUST_NOW, NOW)).toMatch(/5 minutos/);
    expect(formatRelative(minutesAgo(5), "es", JUST_NOW, NOW)).toMatch(/5 minutos/);
  });

  it("falls back to the absolute date from seven days on", () => {
    const value = minutesAgo(8 * 1440);
    expect(formatRelative(value, "en", JUST_NOW, NOW, SAO_PAULO)).toBe(
      formatDateTimeIn(value, "en", SAO_PAULO),
    );
  });
});

describe("invalid values", () => {
  it("does not throw and returns an empty string", () => {
    expect(formatDateTimeIn("not-a-date", "en")).toBe("");
    expect(formatDayIn("not-a-date", "en")).toBe("");
    expect(formatTimeIn("not-a-date", "en")).toBe("");
    expect(dayKeyOf("not-a-date")).toBe("");
    expect(formatDateTimeIn(new Date(Number.NaN), "pt")).toBe("");
  });

  it("formatRelative returns the just now text", () => {
    expect(formatRelative("not-a-date", "en", JUST_NOW, NOW)).toBe(JUST_NOW);
  });
});
