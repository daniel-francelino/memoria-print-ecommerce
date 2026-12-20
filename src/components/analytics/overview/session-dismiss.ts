import { useCallback, useSyncExternalStore } from "react";
import { readStoredText, writeStoredText } from "@/lib/shared/stored";

export const LOWER_BOUND_DISMISS_KEY = "analytics-lower-bound-dismissed";

const DISMISSED_VALUE = "1";
const SESSION = "session";
const listeners = new Set<() => void>();

export function readDismissed(key: string): boolean {
  return typeof window !== "undefined" && readStoredText(key, SESSION) === DISMISSED_VALUE;
}

export function writeDismissed(key: string): void {
  if (typeof window !== "undefined") writeStoredText(key, DISMISSED_VALUE, SESSION);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSessionDismiss(key: string): [boolean, () => void] {
  const dismissed = useSyncExternalStore(
    subscribe,
    () => readDismissed(key),
    () => true,
  );
  const dismiss = useCallback(() => {
    writeDismissed(key);
    listeners.forEach((listener) => listener());
  }, [key]);
  return [dismissed, dismiss];
}
