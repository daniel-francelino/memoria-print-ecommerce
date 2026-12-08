import type { Caller } from "@/lib/shared/auth/server-guards";
import { logError } from "@/lib/shared/logger";
import { GELATO_STORE_ID_ENV, podStoreProviderFor } from "@/lib/erp/pod/provider-factory.server";
import { PodResolutionError } from "@/lib/erp/pod/quote-refresh";
import { asStoreProvider, type StoreProviderPort } from "@/lib/erp/pod/store-lifecycle";
import { signPrintUrl } from "@/lib/erp/pod/print-url.server";
import {
  GELATO_STORE_FILE_URL_SECONDS,
  STORE_ID_PATTERN,
  STORE_PROVIDER_CODE,
} from "@/lib/erp/pod/store/types";

export const StoreProviderLoadKind = {
  Ok: "ok",
  NotConfigured: "not_configured",
  LoadFailed: "load_failed",
} as const;

export type StoreProviderLoad =
  | { kind: typeof StoreProviderLoadKind.Ok; provider: StoreProviderPort; storeId: string }
  | { kind: typeof StoreProviderLoadKind.NotConfigured }
  | { kind: typeof StoreProviderLoadKind.LoadFailed };

const readStoreId = (): string | null => {
  const raw = typeof process !== "undefined" ? process.env[GELATO_STORE_ID_ENV]?.trim() : undefined;
  return raw && STORE_ID_PATTERN.test(raw) ? raw : null;
};

export async function loadStoreProvider(
  caller: Pick<Caller, "supabase">,
): Promise<StoreProviderLoad> {
  const { data: row, error } = await caller.supabase
    .from("pod_providers")
    .select("active")
    .eq("code", STORE_PROVIDER_CODE)
    .maybeSingle();
  if (error) return { kind: StoreProviderLoadKind.LoadFailed };
  const storeId = readStoreId();
  if (!storeId) return { kind: StoreProviderLoadKind.NotConfigured };
  try {
    const provider = asStoreProvider(podStoreProviderFor(STORE_PROVIDER_CODE, row));
    return provider
      ? { kind: StoreProviderLoadKind.Ok, provider, storeId }
      : { kind: StoreProviderLoadKind.NotConfigured };
  } catch (failure) {
    if (failure instanceof PodResolutionError) {
      return { kind: StoreProviderLoadKind.NotConfigured };
    }
    logError(
      "store provider resolution failed",
      failure instanceof Error ? failure.name : "unknown",
    );
    return { kind: StoreProviderLoadKind.NotConfigured };
  }
}

export const signStoreFileUrl = (storageKey: string) =>
  signPrintUrl(storageKey, GELATO_STORE_FILE_URL_SECONDS);
