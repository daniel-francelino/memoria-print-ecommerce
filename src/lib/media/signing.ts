import type { requireActionServer } from "@/lib/auth/server-guards";

import { SIGNED_URL_SECONDS } from "./limits";

type Caller = NonNullable<Awaited<ReturnType<typeof requireActionServer>>>;

/**
 * Temporary links to private objects of the `media` bucket, signed with the caller's session
 * (so Storage policies apply). Objects that cannot be signed are simply left out.
 */
export const signUrls = async (
  caller: Caller,
  keys: (string | null | undefined)[],
  seconds = SIGNED_URL_SECONDS,
  downloadName?: string,
) => {
  const unique = [...new Set(keys.filter((key): key is string => !!key))];
  const urls = new Map<string, string>();
  if (unique.length === 0) return urls;

  const { data, error } = await caller.supabase.storage
    .from("media")
    .createSignedUrls(unique, seconds, downloadName ? { download: downloadName } : undefined);
  if (error) {
    console.error("[media] signing failed:", error.message);
    return urls;
  }

  for (const item of data) {
    if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  }
  return urls;
};
