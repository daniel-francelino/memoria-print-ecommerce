import { createGelatoPodProvider } from "@/lib/shared/pod/gelato/gelato-provider.server";
import type { PodProvider } from "@/lib/shared/pod/provider";
import { PodWebhookEnv } from "@/lib/erp/pod/webhook/types";

export const POD_CONFIRM_API_KEY_ENV = "GELATO_API_KEY";

export function resolveConfirmProvider(
  readEnv: (name: string) => string | undefined,
): PodProvider | null {
  const apiKey = readEnv(POD_CONFIRM_API_KEY_ENV)?.trim();
  const storeId = readEnv(PodWebhookEnv.StoreId)?.trim();
  return apiKey ? createGelatoPodProvider({ apiKey, ...(storeId ? { storeId } : {}) }) : null;
}
