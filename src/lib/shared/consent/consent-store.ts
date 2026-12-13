import { ConsentStatus } from "@/lib/shared/consent/consent-constants";
import {
  readConsentFromCookieHeader,
  serializeConsentCookie,
} from "@/lib/shared/consent/consent-cookie";

const SECURE_PROTOCOL = "https:";

type Listener = (status: ConsentStatus | null) => void;

const listeners = new Set<Listener>();
let current: ConsentStatus | null = null;
let loaded = false;

const cookieHeader = (): string | null =>
  typeof document === "undefined" ? null : document.cookie;

export const isGlobalPrivacyControl = (): boolean =>
  typeof navigator !== "undefined" &&
  (navigator as { globalPrivacyControl?: unknown }).globalPrivacyControl === true;

const effective = (status: ConsentStatus | null): ConsentStatus | null =>
  isGlobalPrivacyControl() ? ConsentStatus.Denied : status;

const load = () => {
  if (loaded || typeof document === "undefined") return;
  loaded = true;
  current = effective(readConsentFromCookieHeader(cookieHeader()));
};

const publish = () => {
  for (const listener of [...listeners]) listener(current);
};

export const getConsent = (): ConsentStatus | null => {
  load();
  return current;
};

export const isConsentGranted = (): boolean => getConsent() === ConsentStatus.Granted;

export const refreshConsent = (): ConsentStatus | null => {
  loaded = false;
  const before = current;
  load();
  if (before !== current) publish();
  return current;
};

export const setConsent = (requested: ConsentStatus): ConsentStatus => {
  const status = effective(requested) ?? requested;
  if (typeof document === "undefined") return status;
  document.cookie = serializeConsentCookie(status, {
    secure: window.location.protocol === SECURE_PROTOCOL,
  });
  loaded = true;
  current = status;
  publish();
  return status;
};

export const subscribeConsent = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const onConsentGranted = (callback: () => void): (() => void) => {
  if (isConsentGranted()) callback();
  return subscribeConsent((status) => {
    if (status === ConsentStatus.Granted) callback();
  });
};
