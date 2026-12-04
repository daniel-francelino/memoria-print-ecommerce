import { createGelatoPodProvider } from "@/lib/shared/pod/gelato/gelato-provider.server";
import type { PodProvider } from "@/lib/shared/pod/provider";

export const POD_CONFIRM_API_KEY_ENV = "GELATO_API_KEY";

export function resolveConfirmProvider(
  readEnv: (name: string) => string | undefined,
): PodProvider | null {
  const apiKey = readEnv(POD_CONFIRM_API_KEY_ENV)?.trim();
  return apiKey ? createGelatoPodProvider({ apiKey }) : null;
}
