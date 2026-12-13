import { createGelatoPodProvider } from "@/lib/shared/pod/gelato/gelato-provider.server";
import { resolvePodProvider, type PodProviderFactory } from "@/lib/erp/pod/quote-refresh";

export const GELATO_API_KEY_ENV = "GELATO_API_KEY";
export const GELATO_STORE_ID_ENV = "GELATO_STORE_ID";

const factories: Readonly<Record<string, PodProviderFactory>> = {
  gelato: (apiKey) => createGelatoPodProvider({ apiKey }),
};

const readEnv = (name: string): string | undefined => {
  const value = typeof process !== "undefined" ? process.env[name] : undefined;
  return value && value.trim() !== "" ? value.trim() : undefined;
};

export function podProviderFor(code: string, row: { active: boolean } | null) {
  return resolvePodProvider({
    code,
    row,
    apiKey: code === "gelato" ? readEnv(GELATO_API_KEY_ENV) : undefined,
    factories,
  });
}

export function podStoreProviderFor(code: string, row: { active: boolean } | null) {
  const storeId = code === "gelato" ? readEnv(GELATO_STORE_ID_ENV) : undefined;
  const storeFactories: Readonly<Record<string, PodProviderFactory>> = {
    gelato: (apiKey) => createGelatoPodProvider({ apiKey, ...(storeId ? { storeId } : {}) }),
  };
  return resolvePodProvider({
    code,
    row,
    apiKey: code === "gelato" && storeId ? readEnv(GELATO_API_KEY_ENV) : undefined,
    factories: storeFactories,
  });
}
