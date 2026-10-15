import type { z } from "zod";
import { attempt } from "@/lib/shared/attempt";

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

export function writeStored(key: string, value: unknown, storage: "local" | "session" = "local") {
  attempt(() => {
    const area = storage === "local" ? window.localStorage : window.sessionStorage;
    if (value === null) area.removeItem(key);
    else area.setItem(key, JSON.stringify(value));
  });
}
