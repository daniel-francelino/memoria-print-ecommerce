import { logError } from "@/lib/shared/logger";
import type { ServiceRpcArgs, ServiceRpcName } from "@/lib/shared/supabase/service.server";

export const ANALYTICS_BUDGET_MS = 300;
export const ANALYTICS_LOG_TAG = "shop_analytics";
export const ANALYTICS_COUNT_FAILED = "count_failed";

export type AnalyticsRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export const countSafely = async (
  rpc: AnalyticsRpc,
  name: ServiceRpcName,
  args: ServiceRpcArgs,
  budgetMs: number = ANALYTICS_BUDGET_MS,
): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, budgetMs);
  });
  const call = (async () => {
    try {
      await rpc(name, args);
    } catch {
      logError(ANALYTICS_LOG_TAG, ANALYTICS_COUNT_FAILED);
    }
  })();
  try {
    await Promise.race([call, budget]);
  } finally {
    clearTimeout(timer);
  }
};
