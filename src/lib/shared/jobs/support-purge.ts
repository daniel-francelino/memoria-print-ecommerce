import { logError } from "@/lib/shared/logger";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";
import type { ServerStorage } from "@/lib/shared/storage/types";
import type { JobRpc } from "@/lib/shared/jobs/runner";

export const SUPPORT_PURGE_BATCH = 100;
export const SUPPORT_PURGE_MAX_BATCHES = 20;

const LOG_TAG = "support-purge";
export const SUPPORT_PURGE_UNAVAILABLE_REASON = "storage_unavailable";

export const pathsOf = (answer: unknown): string[] => {
  const raw = (answer as { status?: unknown; paths?: unknown } | null) ?? {};
  if (raw.status !== "ok" || !Array.isArray(raw.paths)) return [];
  return raw.paths.filter((path): path is string => typeof path === "string");
};

export const purgeSupportAttachments = async (
  rpc: JobRpc,
  storage: ServerStorage | null,
  signal: AbortSignal,
): Promise<number> => {
  if (!storage) {
    logError(LOG_TAG, SUPPORT_PURGE_UNAVAILABLE_REASON);
    return 0;
  }
  let total = 0;
  const skipped = new Set<string>();
  for (let batch = 0; batch < SUPPORT_PURGE_MAX_BATCHES; batch += 1) {
    signal.throwIfAborted();
    const paths = pathsOf(
      await rpc(ServiceRpc.SupportAttachmentsPurgeList, { p_limit: SUPPORT_PURGE_BATCH }),
    );
    const fresh = paths.filter((path) => !skipped.has(path));
    if (fresh.length === 0) return total;
    const done: string[] = [];
    const failed: string[] = [];
    const removedAll = await storage.remove(fresh);
    if (removedAll.ok) done.push(...fresh);
    else
      for (const path of fresh) {
        signal.throwIfAborted();
        const removed = await storage.remove([path]);
        (removed.ok ? done : failed).push(path);
      }
    if (done.length > 0) await rpc(ServiceRpc.SupportAttachmentsPurgeDone, { p_paths: done });
    if (failed.length > 0) {
      await rpc(ServiceRpc.SupportAttachmentsPurgeFailed, { p_paths: failed });
      for (const path of failed) skipped.add(path);
    }
    total += done.length;
    if (paths.length < SUPPORT_PURGE_BATCH) return total;
  }
  return total;
};
