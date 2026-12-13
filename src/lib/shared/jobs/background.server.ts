import { logError } from "@/lib/shared/logger";
import { ANALYTICS_BUDGET_MS, ANALYTICS_LOG_TAG } from "./analytics-count";

export const BACKGROUND_TASK_FAILED = "background_failed";

type WaitUntilHost = { waitUntil?: unknown };

const swallow = (): void => {
  logError(ANALYTICS_LOG_TAG, BACKGROUND_TASK_FAILED);
};

const bounded = (task: () => Promise<unknown>, budgetMs: number): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, budgetMs);
  });
  const run = (async () => {
    try {
      await task();
    } catch {
      swallow();
    }
  })();
  return Promise.race([run, budget]).finally(() => clearTimeout(timer));
};

export const runInBackground = (
  task: () => Promise<unknown>,
  host?: object | null,
  budgetMs: number = ANALYTICS_BUDGET_MS,
): void => {
  try {
    const pending = bounded(task, budgetMs).catch(swallow);
    const waitUntil = (host as WaitUntilHost | null | undefined)?.waitUntil;
    if (typeof waitUntil === "function") waitUntil.call(host, pending);
  } catch {
    swallow();
  }
};
