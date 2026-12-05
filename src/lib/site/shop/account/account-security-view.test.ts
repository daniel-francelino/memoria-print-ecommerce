import { describe, expect, it } from "vitest";
import {
  countryNameOf,
  hasOtherSessions,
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
