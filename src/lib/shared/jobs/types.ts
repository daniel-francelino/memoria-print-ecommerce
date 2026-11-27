import type { ValueOf } from "@/lib/shared/enums";

export const JobState = {
  Queued: "queued",
  Running: "running",
  Done: "done",
  Failed: "failed",
  Dead: "dead",
} as const;
export type JobState = ValueOf<typeof JobState>;
