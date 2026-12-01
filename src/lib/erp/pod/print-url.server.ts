import { mediaPublicStorage } from "@/lib/shared/storage/server";
import { POD_PRINT_URL_SECONDS } from "./send-types";

export const signPrintUrl = async (storageKey: string): Promise<string | null> => {
  const storage = mediaPublicStorage();
  if (!storage) return null;
  const urls = await storage.signUrls([storageKey], POD_PRINT_URL_SECONDS, undefined, false);
  return urls.get(storageKey) ?? null;
};
