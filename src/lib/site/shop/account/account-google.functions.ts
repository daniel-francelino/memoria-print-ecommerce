import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { logError } from "@/lib/shared/logger";
import {
  markNoStore,
  readAccountToken,
  writeAccountToken,
} from "@/lib/site/shop/account/account-cookie";
import {
  GoogleIntent,
  runGoogleLinkVerify,
  runGoogleStart,
} from "@/lib/site/shop/account/account-google";
import {
  clearOauthCookie,
  readOauthCookie,
  writeOauthCookie,
} from "@/lib/site/shop/account/account-google-cookie";
import { claimAfterSignIn } from "@/lib/site/shop/cart-claim.server";
import { callerOf } from "@/lib/site/shop/account/account-server.server";
import { buildGoogleDeps, configOf } from "@/lib/site/shop/account/account-google-server.server";
import {
  ACCOUNT_GENERIC_MESSAGE,
  AccountActionReason,
} from "@/lib/site/shop/account/account-types";

const LOG_TAG = "account";
const COOKIE_NOT_WRITTEN = "account_cookie_not_written";
const RETURN_TO_MAX = 512;
const CODE_PATTERN = /^[0-9]{6}$/;
export const getGoogleAvailability = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ available: boolean }> => {
    markNoStore();
    return { available: configOf() !== null };
  },
);

const startGoogleSchema = z.object({
  intent: z.enum([GoogleIntent.SignIn, GoogleIntent.Link]),
  returnTo: z.string().max(RETURN_TO_MAX).optional(),
});

export const startGoogleAuth = createServerFn({ method: "POST" })
  .validator(startGoogleSchema)
  .handler(
    async ({
      data,
    }): Promise<
      { ok: true; url: string } | { ok: false; reason: AccountActionReason; message: string }
    > => {
      markNoStore();
      const caller = await callerOf();
      if (!caller) {
        return { ok: false, reason: AccountActionReason.Generic, message: ACCOUNT_GENERIC_MESSAGE };
      }
      const result = await runGoogleStart(buildGoogleDeps(), caller, readAccountToken(), data);
      if (!result.ok) return result;
      writeOauthCookie(result.cookie);
      return { ok: true, url: result.url };
    },
  );

const verifyGoogleLinkSchema = z.object({ code: z.string().trim().regex(CODE_PATTERN) });

export const verifyGoogleLinkCode = createServerFn({ method: "POST" })
  .validator(verifyGoogleLinkSchema)
  .handler(
    async ({ data }): Promise<{ ok: true; next: string } | { ok: false; message: string }> => {
      markNoStore();
      const caller = await callerOf();
      if (!caller) return { ok: false, message: ACCOUNT_GENERIC_MESSAGE };
      const result = await runGoogleLinkVerify(
        buildGoogleDeps(),
        caller,
        readOauthCookie(),
        data.code,
        readAccountToken(),
      );
      if (!result.ok) return { ok: false, message: result.message };
      if (!writeAccountToken(result.token, result.expiresAt)) {
        logError(LOG_TAG, COOKIE_NOT_WRITTEN);
        return { ok: false, message: ACCOUNT_GENERIC_MESSAGE };
      }
      clearOauthCookie();
      await claimAfterSignIn(result.token);
      return { ok: true, next: result.next };
    },
  );
