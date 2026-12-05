import { createServerFn } from "@tanstack/react-start";
import { markNoStore } from "@/lib/site/shop/account/account-cookie";
import {
  NO_PENDING_LINK,
  readPendingLink,
  type GoogleLinkPending,
} from "@/lib/site/shop/account/account-google-link";
import { readOauthCookie } from "@/lib/site/shop/account/account-google-cookie";
import { buildGoogleDeps } from "@/lib/site/shop/account/account-google-server.server";

export const getGoogleLinkPending = createServerFn({ method: "POST" }).handler(
  async (): Promise<GoogleLinkPending> => {
    markNoStore();
    try {
      return await readPendingLink(buildGoogleDeps().cookieSecret(), readOauthCookie());
    } catch {
      return NO_PENDING_LINK;
    }
  },
);
