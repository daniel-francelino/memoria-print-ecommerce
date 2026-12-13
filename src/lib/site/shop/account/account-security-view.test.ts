import { describe, expect, it } from "vitest";
import { Activity, KeyRound } from "lucide-react";
import {
  DayGroupKind,
  DeviceKind,
  SECURITY_EVENT_ICON,
  countryNameOf,
  deviceKindOf,
  groupSecurityEventsByDay,
  hasOtherSessions,
  securityEventIconOf,
  securityEventKeyOf,
  securityEventLabel,
  sessionRowsOf,
} from "@/lib/site/shop/account/account-security-view";
import type { AccountSessionItem } from "@/lib/site/shop/account/account-sessions";
import { ACCOUNT_SECURITY_EVENT_KEYS } from "@/lib/site/shop/shop-texts";

const UNKNOWN_DEVICE = "Unknown device";
const FALLBACK = "Account activity";

const item = (overrides: Partial<AccountSessionItem>): AccountSessionItem => ({
  id: "00000000-0000-4000-8000-000000000001",
  label: "Chrome on Windows",
  country: "PT",
  createdAt: "2026-01-01T10:00:00Z",
  lastSeenAt: "2026-01-02T10:00:00Z",
  current: false,
  ...overrides,
});

describe("securityEventKeyOf", () => {
  it("maps every known kind to a distinct text key", () => {
    const kinds = [
      "password_changed",
      "password_reset",
      "credential_added",
      "credential_removed",
      "email_changed",
      "sessions_revoked",
      "locked",
      "google_linked",
      "data_exported",
    ];
    const keys = kinds.map((kind) => securityEventKeyOf(kind));
    expect(new Set(keys).size).toBe(kinds.length);
    expect([...keys].sort()).toEqual([...ACCOUNT_SECURITY_EVENT_KEYS].sort());
  });

  it("returns null for unknown or prototype-like kinds", () => {
    expect(securityEventKeyOf("brand_new_kind")).toBeNull();
    expect(securityEventKeyOf("constructor")).toBeNull();
    expect(securityEventKeyOf("")).toBeNull();
  });
});

describe("securityEventLabel", () => {
  const labels = Object.fromEntries(
    ACCOUNT_SECURITY_EVENT_KEYS.map((key) => [key, `label:${key}`]),
  ) as Record<(typeof ACCOUNT_SECURITY_EVENT_KEYS)[number], string>;

  it("uses the friendly label for known kinds", () => {
    expect(securityEventLabel("email_changed", labels, FALLBACK)).toBe("label:emailChanged");
  });

  it("falls back for unknown kinds", () => {
    expect(securityEventLabel("something_else", labels, FALLBACK)).toBe(FALLBACK);
  });
});

describe("countryNameOf", () => {
  it("returns null for missing or malformed codes", () => {
    expect(countryNameOf(null, "pt")).toBeNull();
    expect(countryNameOf("", "pt")).toBeNull();
    expect(countryNameOf("PRT", "pt")).toBeNull();
    expect(countryNameOf("1!", "pt")).toBeNull();
  });

  it("returns a display name for valid codes, case-insensitive", () => {
    const name = countryNameOf("pt", "en");
    expect(name).toBeTruthy();
    expect(name).toBe(countryNameOf("PT", "en"));
  });
});

describe("sessionRowsOf", () => {
  it("puts the current session first, then newest last seen", () => {
    const rows = sessionRowsOf(
      [
        item({ id: "a", lastSeenAt: "2026-01-02T10:00:00Z" }),
        item({ id: "b", lastSeenAt: "2026-01-05T10:00:00Z" }),
        item({ id: "c", current: true, lastSeenAt: "2026-01-01T10:00:00Z" }),
      ],
      "en",
      UNKNOWN_DEVICE,
    );
    expect(rows.map((row) => row.id)).toEqual(["c", "b", "a"]);
  });

  it("uses the unknown label for empty or blank labels and trims others", () => {
    const rows = sessionRowsOf(
      [
        item({ id: "a", label: null }),
        item({ id: "b", label: "   " }),
        item({ id: "c", label: " Safari " }),
      ],
      "en",
      UNKNOWN_DEVICE,
    );
    const byId = Object.fromEntries(rows.map((row) => [row.id, row.label]));
    expect(byId).toEqual({ a: UNKNOWN_DEVICE, b: UNKNOWN_DEVICE, c: "Safari" });
  });

  it("does not mutate the input", () => {
    const input = [item({ id: "a" }), item({ id: "b", current: true })];
    sessionRowsOf(input, "en", UNKNOWN_DEVICE);
    expect(input.map((entry) => entry.id)).toEqual(["a", "b"]);
  });
});

describe("hasOtherSessions", () => {
  it("is false when only the current session exists", () => {
    const rows = sessionRowsOf([item({ current: true })], "en", UNKNOWN_DEVICE);
    expect(hasOtherSessions(rows)).toBe(false);
  });

  it("is true when another session exists", () => {
    const rows = sessionRowsOf([item({ current: true }), item({ id: "x" })], "en", UNKNOWN_DEVICE);
    expect(hasOtherSessions(rows)).toBe(true);
  });
});

describe("deviceKindOf", () => {
  it("detects phones, tablets and desktops", () => {
    expect(deviceKindOf("Safari on iPhone")).toBe(DeviceKind.Smartphone);
    expect(deviceKindOf("Chrome on Android")).toBe(DeviceKind.Smartphone);
    expect(deviceKindOf("Safari on iPad")).toBe(DeviceKind.Tablet);
    expect(deviceKindOf("Chrome on Windows")).toBe(DeviceKind.Laptop);
    expect(deviceKindOf("Firefox on Linux")).toBe(DeviceKind.Laptop);
    expect(deviceKindOf("Safari on macOS")).toBe(DeviceKind.Laptop);
  });

  it("matches ios only as a whole word", () => {
    expect(deviceKindOf("Safari on iOS")).toBe(DeviceKind.Smartphone);
    expect(deviceKindOf("Chrome on Windows")).toBe(DeviceKind.Laptop);
    expect(deviceKindOf("Positions")).toBe(DeviceKind.Monitor);
  });

  it("falls back to a generic monitor", () => {
    expect(deviceKindOf(null)).toBe(DeviceKind.Monitor);
    expect(deviceKindOf("")).toBe(DeviceKind.Monitor);
    expect(deviceKindOf("Something else")).toBe(DeviceKind.Monitor);
  });

  it("is exposed on session rows from the raw label", () => {
    const rows = sessionRowsOf([item({ label: "Safari on iPad" })], "en", UNKNOWN_DEVICE);
    expect(rows[0]?.device).toBe(DeviceKind.Tablet);
  });
});

describe("securityEventIconOf", () => {
  it("has an icon for every event key", () => {
    for (const key of ACCOUNT_SECURITY_EVENT_KEYS) expect(SECURITY_EVENT_ICON[key]).toBeDefined();
  });

  it("maps known kinds and falls back to activity", () => {
    expect(securityEventIconOf("password_changed")).toBe(KeyRound);
    expect(securityEventIconOf("brand_new_kind")).toBe(Activity);
  });
});

describe("groupSecurityEventsByDay", () => {
  const LISBON = "Europe/Lisbon";
  const SAO_PAULO = "America/Sao_Paulo";
  const NOW = Date.parse("2026-06-15T12:00:00Z");
  const event = (createdAt: string) => ({ kind: "locked" as const, createdAt });

  it("groups newest first into today, yesterday and dated groups", () => {
    const groups = groupSecurityEventsByDay(
      [
        event("2026-06-10T09:00:00Z"),
        event("2026-06-15T08:00:00Z"),
        event("2026-06-14T09:00:00Z"),
        event("2026-06-15T10:00:00Z"),
      ],
      NOW,
      LISBON,
    );
    expect(groups.map((group) => group.kind)).toEqual([
      DayGroupKind.Today,
      DayGroupKind.Yesterday,
      DayGroupKind.Date,
    ]);
    expect(groups[0]?.events.map((entry) => entry.createdAt)).toEqual([
      "2026-06-15T10:00:00Z",
      "2026-06-15T08:00:00Z",
    ]);
  });

  it("finds yesterday across the spring-forward DST change", () => {
    const now = Date.parse("2026-03-30T00:30:00Z");
    const groups = groupSecurityEventsByDay(
      [event("2026-03-29T10:00:00Z"), event("2026-03-28T10:00:00Z")],
      now,
      LISBON,
    );
    expect(groups.map((group) => group.kind)).toEqual([DayGroupKind.Yesterday, DayGroupKind.Date]);
  });

  it("finds yesterday across the 25-hour autumn day", () => {
    const now = Date.parse("2026-10-26T00:30:00Z");
    const groups = groupSecurityEventsByDay(
      [event("2026-10-25T23:30:00Z"), event("2026-10-25T00:10:00Z"), event("2026-10-24T22:30:00Z")],
      now,
      LISBON,
    );
    expect(groups.map((group) => group.kind)).toEqual([DayGroupKind.Yesterday, DayGroupKind.Date]);
    expect(groups[0]?.events).toHaveLength(2);
  });

  it("returns no groups for no events and does not mutate input", () => {
    expect(groupSecurityEventsByDay([], NOW, LISBON)).toEqual([]);
    const input = [event("2026-06-10T09:00:00Z"), event("2026-06-15T10:00:00Z")];
    groupSecurityEventsByDay(input, NOW, LISBON);
    expect(input[0]?.createdAt).toBe("2026-06-10T09:00:00Z");
  });

  it("moves an event to yesterday in Lisbon but keeps it today in Sao Paulo", () => {
    const now = Date.parse("2026-06-16T00:30:00Z");
    const events = [event("2026-06-15T12:00:00Z")];
    expect(groupSecurityEventsByDay(events, now, LISBON)[0]?.kind).toBe(DayGroupKind.Yesterday);
    expect(groupSecurityEventsByDay(events, now, SAO_PAULO)[0]?.kind).toBe(DayGroupKind.Today);
  });

  it("moves an event to today in Sao Paulo but keeps it yesterday in Lisbon", () => {
    const now = Date.parse("2026-06-15T02:30:00Z");
    const events = [event("2026-06-14T12:00:00Z")];
    expect(groupSecurityEventsByDay(events, now, LISBON)[0]?.kind).toBe(DayGroupKind.Yesterday);
    expect(groupSecurityEventsByDay(events, now, SAO_PAULO)[0]?.kind).toBe(DayGroupKind.Today);
  });

  it("splits one UTC day into two groups where the zone offset crosses midnight", () => {
    const now = Date.parse("2026-06-16T12:00:00Z");
    const events = [event("2026-06-15T23:30:00Z"), event("2026-06-15T12:00:00Z")];
    expect(groupSecurityEventsByDay(events, now, "UTC")).toHaveLength(1);
    expect(groupSecurityEventsByDay(events, now, LISBON)).toHaveLength(2);
  });
});
