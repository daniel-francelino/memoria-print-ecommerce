import { logError } from "@/lib/shared/logger";
import type { SupportUploadDeps } from "@/lib/site/shop/support/support-attachments";
import { supportStorage } from "@/lib/site/shop/support/support-storage.server";

const LOG_TAG = "support-storage";

export const supportUploadDeps = (): SupportUploadDeps => ({
  newId: () => crypto.randomUUID(),
  put: async (path, bytes, mime) => {
    const target = supportStorage();
    return target ? target.put(path, bytes, mime) : false;
  },
  remove: async (paths) => {
    const target = supportStorage();
    if (!target) return;
    const removed = await target.storage.remove(paths);
    if (!removed.ok) logError(LOG_TAG, "remove_failed");
  },
});

export const signSupportUrl = async (
  path: string,
  seconds: number,
  downloadName?: string,
): Promise<string | null> => {
  const target = supportStorage();
  if (!target) return null;
  const urls = await target.storage.signUrls([path], seconds, downloadName);
  return urls.get(path) ?? null;
};
