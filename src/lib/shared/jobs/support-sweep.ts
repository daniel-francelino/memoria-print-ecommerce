import { logError } from "@/lib/shared/logger";
import { pathsOf } from "@/lib/shared/jobs/support-purge";
import type { JobRpc } from "@/lib/shared/jobs/runner";
import type { ServerStorage } from "@/lib/shared/storage/types";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

export const SUPPORT_ORPHAN_PREFIX = "support/";
export const SUPPORT_ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;
export const SUPPORT_ORPHAN_SAFETY_MARGIN_MS = 60 * 60 * 1000;
export const SUPPORT_ORPHAN_BATCH = 100;
export const SUPPORT_ORPHAN_MAX_REMOVALS = 500;

const LOG_TAG = "support-sweep";
const LIST_FAILED_REASON = "list_failed";
const REMOVE_FAILED_REASON = "remove_failed";
const NO_LISTING_REASON = "list_unsupported";
export const SUPPORT_SWEEP_UNAVAILABLE_REASON = "storage_unavailable";

const SUPPORT_OBJECT_PATH =
  /^support\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export const sweepOrphanSupportUploads = async (
  rpc: JobRpc,
  storage: ServerStorage | null,
  signal: AbortSignal,
  now: () => number = Date.now,
): Promise<number> => {
  if (!storage) {
    logError(LOG_TAG, SUPPORT_SWEEP_UNAVAILABLE_REASON);
    return 0;
  }
  if (!storage.list) {
    logError(LOG_TAG, NO_LISTING_REASON);
    return 0;
  }
  const listing = await storage.list(SUPPORT_ORPHAN_PREFIX);
  if (!listing) {
    logError(LOG_TAG, LIST_FAILED_REASON);
    return 0;
  }
  const cutoff = now() - SUPPORT_ORPHAN_MIN_AGE_MS - SUPPORT_ORPHAN_SAFETY_MARGIN_MS;
  const old = listing.objects
    .filter(
      (object) =>
        SUPPORT_OBJECT_PATH.test(object.key) &&
        object.modifiedAt !== undefined &&
        object.modifiedAt <= cutoff,
    )
    .map((object) => object.key)
    .slice(0, SUPPORT_ORPHAN_MAX_REMOVALS);
  let removed = 0;
  for (let from = 0; from < old.length; from += SUPPORT_ORPHAN_BATCH) {
    signal.throwIfAborted();
    const orphans = pathsOf(
      await rpc(ServiceRpc.SupportAttachmentsUnreferenced, {
        p_paths: old.slice(from, from + SUPPORT_ORPHAN_BATCH),
      }),
    );
    if (orphans.length === 0) continue;
    signal.throwIfAborted();
    const result = await storage.remove(orphans);
    if (result.ok) removed += orphans.length;
    else logError(LOG_TAG, REMOVE_FAILED_REASON);
  }
  return removed;
};
