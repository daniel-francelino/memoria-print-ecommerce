import {
  CONSENT_COOKIE_MAX_AGE_SECONDS,
  CONSENT_COOKIE_NAME,
  CONSENT_POLICY_VERSION,
  ConsentStatus,
} from "@/lib/shared/consent/consent-constants";

const VALUE_PREFIX = "v";
const VALUE_SEPARATOR = ".";
const COOKIE_SEPARATOR = ";";
const PAIR_SEPARATOR = "=";
const VALUE_PATTERN = /^v([1-9]\d{0,5})\.([a-z]{1,16})$/;

export type ConsentCookieOptions = { secure?: boolean };

export const isConsentStatus = (value: unknown): value is ConsentStatus =>
  value === ConsentStatus.Granted || value === ConsentStatus.Denied;

export const serializeConsentValue = (
  status: ConsentStatus,
  version: number = CONSENT_POLICY_VERSION,
): string => `${VALUE_PREFIX}${version}${VALUE_SEPARATOR}${status}`;

export const parseConsentValue = (
  value: string | null | undefined,
  version: number = CONSENT_POLICY_VERSION,
): ConsentStatus | null => {
  if (typeof value !== "string") return null;
  const match = VALUE_PATTERN.exec(value);
  if (!match) return null;
  if (Number(match[1]) !== version) return null;
  return isConsentStatus(match[2]) ? match[2] : null;
};

export const readConsentFromCookieHeader = (
  header: string | null | undefined,
  version: number = CONSENT_POLICY_VERSION,
): ConsentStatus | null => {
  if (typeof header !== "string" || header === "") return null;
  for (const part of header.split(COOKIE_SEPARATOR)) {
    const trimmed = part.trim();
    const at = trimmed.indexOf(PAIR_SEPARATOR);
    if (at < 0) continue;
    if (trimmed.slice(0, at) !== CONSENT_COOKIE_NAME) continue;
    return parseConsentValue(trimmed.slice(at + 1), version);
  }
  return null;
};

export const serializeConsentCookie = (
  status: ConsentStatus,
  options: ConsentCookieOptions = {},
  version: number = CONSENT_POLICY_VERSION,
): string => {
  const attributes = [
    `${CONSENT_COOKIE_NAME}${PAIR_SEPARATOR}${serializeConsentValue(status, version)}`,
    "Path=/",
    `Max-Age=${CONSENT_COOKIE_MAX_AGE_SECONDS}`,
    "SameSite=Lax",
  ];
  if (options.secure) attributes.push("Secure");
  return attributes.join("; ");
};
