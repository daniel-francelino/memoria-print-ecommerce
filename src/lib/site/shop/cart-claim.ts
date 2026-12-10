import { z } from "zod";
import { fail, parseOutput, type Failure } from "@/lib/shared/server-utils";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import { cartSchema, type Cart } from "@/lib/site/shop/cart-types";

export const CART_CLAIM_UNAVAILABLE_MESSAGE =
  "Indisponível no momento. Tente novamente mais tarde.";

const CART_NOT_FOUND = "cart_not_found";
const ACCOUNT_REQUIRED = "account_required";
const TOKEN_CONFLICT = "cart_token_conflict";

export const cartClaimSchema = cartSchema.extend({
  merged: z.number().int().min(0),
  dropped: z.number().int().min(0),
});

export type CartClaimDeps = {
  rpc: (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;
  hash: (token: string) => Promise<string>;
  newToken: () => string;
};

export type CartClaimInput = {
  cartToken: string | null;
  sessionToken: string;
};

export type CartClaimed = {
  ok: true;
  cart: Cart | null;
  merged: number;
  dropped: number;
  adoptedToken: string | null;
  staleCartCookie: boolean;
};

export type CartClaimOutcome = CartClaimed | Failure;

export const accountRequired = fail({ message: ACCOUNT_REQUIRED });

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : CART_CLAIM_UNAVAILABLE_MESSAGE;

const nothingToClaim = (staleCartCookie: boolean): CartClaimed => ({
  ok: true,
  cart: null,
  merged: 0,
  dropped: 0,
  adoptedToken: null,
  staleCartCookie,
});

const call = async (deps: CartClaimDeps, input: CartClaimInput, newToken: string) =>
  deps.rpc(ServiceRpc.ShopCartClaim, {
    p_token_hash: input.cartToken ? await deps.hash(input.cartToken) : null,
    p_session_hash: await deps.hash(input.sessionToken),
    p_new_token_hash: await deps.hash(newToken),
  });

const wasAttached = async (deps: CartClaimDeps, input: CartClaimInput, newToken: string) => {
  if (!input.cartToken) return true;
  try {
    await deps.rpc(ServiceRpc.ShopCartGet, { p_token_hash: await deps.hash(newToken) });
    return true;
  } catch {
    return false;
  }
};

export const runCartClaim = async (
  deps: CartClaimDeps,
  input: CartClaimInput,
): Promise<CartClaimOutcome> => {
  let newToken = deps.newToken();
  let raw: unknown;
  try {
    try {
      raw = await call(deps, input, newToken);
    } catch (error) {
      if (!messageOf(error).includes(TOKEN_CONFLICT)) throw error;
      newToken = deps.newToken();
      raw = await call(deps, input, newToken);
    }
  } catch (error) {
    const message = messageOf(error);
    if (message.includes(CART_NOT_FOUND)) return nothingToClaim(input.cartToken !== null);
    return fail({ message }, CART_CLAIM_UNAVAILABLE_MESSAGE);
  }
  const parsed = parseOutput(cartClaimSchema, raw, CART_CLAIM_UNAVAILABLE_MESSAGE);
  if (!parsed.ok) return parsed;
  const { merged, dropped, ...cart } = parsed.value;
  const attached = await wasAttached(deps, input, newToken);
  return {
    ok: true,
    cart,
    merged,
    dropped,
    adoptedToken: attached ? newToken : null,
    staleCartCookie: false,
  };
};
