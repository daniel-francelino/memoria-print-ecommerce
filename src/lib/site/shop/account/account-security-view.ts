import type { Language } from "@/lib/shared/content/types";
import type {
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

export type SessionRowView = {
  id: string;
  label: string;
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
