import {
  Activity,
  Download,
  KeyRound,
  Laptop,
  Link2,
  LogOut,
  Mail,
  Monitor,
  ShieldAlert,
  ShieldMinus,
  ShieldPlus,
  Smartphone,
  Tablet,
  type LucideIcon,
} from "lucide-react";
import type { Language } from "@/lib/shared/content/types";
import { dayKeyOf } from "@/lib/shared/format";
import type {
  AccountSecurityEventItem,
  AccountSecurityEventKind,
  AccountSessionItem,
} from "@/lib/site/shop/account/account-sessions";
import type { AccountSecurityEventKey } from "@/lib/site/shop/shop-texts";

export const SecurityEventKey = {
  PasswordChanged: "passwordChanged",
  PasswordReset: "passwordReset",
  CredentialAdded: "credentialAdded",
  CredentialRemoved: "credentialRemoved",
  EmailChanged: "emailChanged",
  SessionsRevoked: "sessionsRevoked",
  Locked: "locked",
  GoogleLinked: "googleLinked",
  DataExported: "dataExported",
} as const satisfies Record<string, AccountSecurityEventKey>;

const EVENT_KEY_BY_KIND: Record<AccountSecurityEventKind, AccountSecurityEventKey> = {
  password_changed: SecurityEventKey.PasswordChanged,
  password_reset: SecurityEventKey.PasswordReset,
  credential_added: SecurityEventKey.CredentialAdded,
  credential_removed: SecurityEventKey.CredentialRemoved,
  email_changed: SecurityEventKey.EmailChanged,
  sessions_revoked: SecurityEventKey.SessionsRevoked,
  locked: SecurityEventKey.Locked,
  google_linked: SecurityEventKey.GoogleLinked,
  data_exported: SecurityEventKey.DataExported,
};

const hasOwn = (record: object, key: string): boolean => Object.hasOwn(record, key);

export const securityEventKeyOf = (kind: string): AccountSecurityEventKey | null =>
  hasOwn(EVENT_KEY_BY_KIND, kind) ? EVENT_KEY_BY_KIND[kind as AccountSecurityEventKind] : null;

export const securityEventLabel = (
  kind: string,
  labels: Record<AccountSecurityEventKey, string>,
  fallback: string,
): string => {
  const key = securityEventKeyOf(kind);
  return key ? labels[key] : fallback;
};

const COUNTRY_CODE_PATTERN = /^[A-Za-z]{2}$/;

export const countryNameOf = (code: string | null, language: Language): string | null => {
  if (!code || !COUNTRY_CODE_PATTERN.test(code)) return null;
  const upper = code.toUpperCase();
  try {
    return new Intl.DisplayNames([language], { type: "region" }).of(upper) ?? upper;
  } catch {
    return upper;
  }
};

export const DeviceKind = {
  Smartphone: "smartphone",
  Tablet: "tablet",
  Laptop: "laptop",
  Monitor: "monitor",
} as const;
export type DeviceKind = (typeof DeviceKind)[keyof typeof DeviceKind];

const TABLET_PATTERN = /ipad|tablet/i;
const SMARTPHONE_PATTERN = /iphone|\bios\b|android/i;
const DESKTOP_PATTERN = /windows|macos|mac os|linux|chromeos|chrome os/i;

export const deviceKindOf = (label: string | null | undefined): DeviceKind => {
  if (!label) return DeviceKind.Monitor;
  if (TABLET_PATTERN.test(label)) return DeviceKind.Tablet;
  if (SMARTPHONE_PATTERN.test(label)) return DeviceKind.Smartphone;
  if (DESKTOP_PATTERN.test(label)) return DeviceKind.Laptop;
  return DeviceKind.Monitor;
};

export const DEVICE_ICON: Record<DeviceKind, LucideIcon> = {
  [DeviceKind.Smartphone]: Smartphone,
  [DeviceKind.Tablet]: Tablet,
  [DeviceKind.Laptop]: Laptop,
  [DeviceKind.Monitor]: Monitor,
};

export const SECURITY_EVENT_ICON: Record<AccountSecurityEventKey, LucideIcon> = {
  passwordChanged: KeyRound,
  passwordReset: KeyRound,
  credentialAdded: ShieldPlus,
  credentialRemoved: ShieldMinus,
  emailChanged: Mail,
  sessionsRevoked: LogOut,
  locked: ShieldAlert,
  googleLinked: Link2,
  dataExported: Download,
};

export const securityEventIconOf = (kind: string): LucideIcon => {
  const key = securityEventKeyOf(kind);
  return key ? SECURITY_EVENT_ICON[key] : Activity;
};

export const DayGroupKind = { Today: "today", Yesterday: "yesterday", Date: "date" } as const;
export type DayGroupKind = (typeof DayGroupKind)[keyof typeof DayGroupKind];

export type SecurityEventDayGroup = {
  dayKey: string;
  kind: DayGroupKind;
  sample: string;
  events: AccountSecurityEventItem[];
};

const previousDayKey = (dayKey: string): string => {
  const [year = 0, month = 1, day = 1] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
};

export const groupSecurityEventsByDay = (
  events: readonly AccountSecurityEventItem[],
  now: number = Date.now(),
  timeZone?: string,
): SecurityEventDayGroup[] => {
  const todayKey = dayKeyOf(new Date(now), timeZone);
  const yesterdayKey = previousDayKey(todayKey);
  const sorted = [...events].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const groups: SecurityEventDayGroup[] = [];
  for (const event of sorted) {
    const dayKey = dayKeyOf(event.createdAt, timeZone);
    const last = groups[groups.length - 1];
    if (last && last.dayKey === dayKey) {
      last.events.push(event);
      continue;
    }
    let kind: DayGroupKind = DayGroupKind.Date;
    if (dayKey === todayKey) kind = DayGroupKind.Today;
    else if (dayKey === yesterdayKey) kind = DayGroupKind.Yesterday;
    groups.push({ dayKey, kind, sample: event.createdAt, events: [event] });
  }
  return groups;
};

export type SessionRowView = {
  id: string;
  label: string;
  device: DeviceKind;
  country: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
};

export const sessionRowsOf = (
  items: readonly AccountSessionItem[],
  language: Language,
  unknownLabel: string,
): SessionRowView[] => {
  const rows = items.map((item) => ({
    id: item.id,
    label: item.label?.trim() ? item.label.trim() : unknownLabel,
    device: deviceKindOf(item.label),
    country: countryNameOf(item.country, language),
    createdAt: item.createdAt,
    lastSeenAt: item.lastSeenAt,
    current: item.current,
  }));
  return rows.sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1;
    return Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
  });
};

export const hasOtherSessions = (rows: readonly SessionRowView[]): boolean =>
  rows.some((row) => !row.current);
