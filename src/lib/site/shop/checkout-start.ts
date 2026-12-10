import { fail, type Failure } from "@/lib/shared/server-utils";
import { accountRequired, type CartClaimOutcome } from "@/lib/site/shop/cart-claim";
import type { CheckoutRequest } from "@/lib/site/shop/checkout";
import type { CheckoutStart } from "@/lib/site/shop/checkout-types";

export { decideCheckoutGate, type CheckoutGate } from "@/lib/site/shop/checkout-gate";

const CART_NOT_FOUND = "cart_not_found";
const CART_CHANGED = "cart_changed";
const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";

export type CheckoutStartDeps = {
  sessionToken: string | null;
  claim: (sessionToken: string) => Promise<{ outcome: CartClaimOutcome; cartToken: string | null }>;
  hash: (value: string) => Promise<string>;
  toBytea: (hex: string) => string;
  allowAccount: (sessionHashHex: string) => Promise<boolean>;
  allowCart: (cartKeyHex: string) => Promise<boolean>;
};

export type CheckoutStartInput = {
  data: CheckoutStart;
  ipHashHex: string;
};

const tooMany = { ok: false, code: "unavailable", message: TOO_MANY_MESSAGE } as const;

export type PreparedCheckout = { ok: true; request: CheckoutRequest } | Failure;

export const prepareCheckout = async (
  deps: CheckoutStartDeps,
  input: CheckoutStartInput,
): Promise<PreparedCheckout> => {
  if (!deps.sessionToken) return accountRequired;
  const sessionHashHex = await deps.hash(deps.sessionToken);
  if (!(await deps.allowAccount(sessionHashHex))) return tooMany;
  const claimed = await deps.claim(deps.sessionToken);
  if (!claimed.outcome.ok) return claimed.outcome;
  const { cart, merged, dropped } = claimed.outcome;
  if (!cart || !claimed.cartToken) return fail({ message: CART_NOT_FOUND });
  if (merged > 0 || dropped > 0) return fail({ message: CART_CHANGED });

  const cartKeyHex = await deps.hash(`${sessionHashHex}:${cart.marketId}`);
  if (!(await deps.allowCart(cartKeyHex))) return tooMany;
  const tokenHashHex = await deps.hash(claimed.cartToken);
  return {
    ok: true,
    request: {
      sessionHash: deps.toBytea(sessionHashHex),
      tokenHash: deps.toBytea(tokenHashHex),
      revision: cart.revision,
      idem: await deps.hash(`${tokenHashHex}:${cart.revision}:${input.data.attemptId}`),
      ipHash: deps.toBytea(input.ipHashHex),
      input: input.data,
    },
  };
};
