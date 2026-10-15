import type { z } from "zod";

/**
 * Browser storage is only a convenience (private windows, blocked storage, old or hand-edited
 * values): what is read is checked against a schema and the `fallback` is used when there is
 * nothing, it is not valid, or storage is unavailable. Never throws.
 */
export function readStored<T>(
  key: string,
  schema: z.ZodType<T>,
  fallback: T,
  storage: "local" | "session" = "local",
): T {
  try {
    const area = storage === "local" ? window.localStorage : window.sessionStorage;
    const raw = area.getItem(key);
    if (!raw) return fallback;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

/** Saves a value in the browser storage (as JSON); `null` removes it. Never throws. */
export function writeStored(key: string, value: unknown, storage: "local" | "session" = "local") {
  try {
    const area = storage === "local" ? window.localStorage : window.sessionStorage;
    if (value === null) area.removeItem(key);
    else area.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}
