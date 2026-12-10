import { logError } from "@/lib/shared/logger";
import type { Failure } from "@/lib/shared/server-utils";
import { serviceRpc } from "@/lib/shared/supabase/service.server";
import { readCached } from "@/lib/site/public/published-read";
import {
  byteaOf,
  clearCartToken,
  newCartToken,
  readCartToken,
  sha256Hex,
  writeCartToken,
} from "@/lib/site/shop/cart-cookie";
import { runCartClaim, type CartClaimOutcome } from "@/lib/site/shop/cart-claim";
import { withCartImages } from "@/lib/site/shop/showcase-join";
import type { Cart } from "@/lib/site/shop/cart-types";

const LOG_TAG = "cart_claim";

export type CartClaimResult =
  { ok: true; cart: Cart | null; merged: number; dropped: number } | Failure;

export type SessionClaim = {
  outcome: CartClaimOutcome;
  cartToken: string | null;
};

const dropStaleCookie = (stale: boolean): null => {
  if (stale) clearCartToken();
  return null;
};

export const claimForSession = async (sessionToken: string): Promise<SessionClaim> => {
  const existing = readCartToken();
  const outcome = await runCartClaim(
    {
      rpc: (name, args) => serviceRpc(name, args),
      hash: async (token) => byteaOf(await sha256Hex(token)),
      newToken: newCartToken,
    },
    { cartToken: existing, sessionToken },
  );
  if (!outcome.ok) return { outcome, cartToken: existing };
  if (!outcome.cart) {
    return { outcome, cartToken: dropStaleCookie(outcome.staleCartCookie) };
  }
  const token = outcome.adoptedToken ?? existing;
  if (token) writeCartToken(token, outcome.cart.expiresAt);
  const read = await readCached();
  const cart = withCartImages(outcome.cart, read.kind === "ok" ? read.site : null);
  return { outcome: { ...outcome, cart }, cartToken: token };
};

export const toClaimResult = (outcome: CartClaimOutcome): CartClaimResult =>
  outcome.ok
    ? { ok: true, cart: outcome.cart, merged: outcome.merged, dropped: outcome.dropped }
    : outcome;

export const claimAfterSignIn = async (sessionToken: string): Promise<void> => {
  try {
    await claimForSession(sessionToken);
  } catch {
    logError(LOG_TAG, "after_sign_in_failed");
  }
};
