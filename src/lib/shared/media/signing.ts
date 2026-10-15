import type { Caller } from "@/lib/shared/auth/server-guards";
import { mediaServerStorage } from "@/lib/shared/storage/server";

import { SIGNED_URL_SECONDS } from "./limits";

/**
 * Temporary links to the library's private objects, signed with the caller's session (so the
 * storage policies apply). Objects that cannot be signed are simply left out. Links for showing
 * pictures (the default lifetime, no download name) are stable: see `ServerStorage.signUrls`.
 */
export const signUrls = (
  caller: Caller,
  keys: (string | null | undefined)[],
  seconds = SIGNED_URL_SECONDS,
  downloadName?: string,
) =>
  mediaServerStorage(caller).signUrls(
    keys,
    seconds,
    downloadName,
    seconds === SIGNED_URL_SECONDS && downloadName === undefined,
  );
