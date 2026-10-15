import type { Caller } from "@/lib/shared/auth/server-guards";
import { mediaServerStorage } from "@/lib/shared/storage/server";
import { SIGNED_URL_SECONDS } from "./limits";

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
