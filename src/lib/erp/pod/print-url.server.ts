import { mediaPublicStorage } from "@/lib/shared/storage/server";
import { POD_PRINT_URL_SECONDS } from "./send-types";

export const signPrintUrl = async (
  storageKey: string,
  seconds: number = POD_PRINT_URL_SECONDS,
): Promise<string | null> => {
  const storage = mediaPublicStorage();
  if (!storage) return null;
  const urls = await storage.signUrls([storageKey], seconds, undefined, false);
  return urls.get(storageKey) ?? null;
};
