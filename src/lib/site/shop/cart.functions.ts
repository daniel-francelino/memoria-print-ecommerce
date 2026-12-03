import { createServerFn } from "@tanstack/react-start";
import { denied, fail, parseOutput, type Result } from "@/lib/shared/server-utils";
import { ServiceRpc, serviceRpc, type ServiceRpcName } from "@/lib/shared/supabase/service.server";
import {
  byteaOf,
  clearCartToken,
  clientIp,
  isSameOrigin,
  newCartToken,
  readCartToken,
  sha256Hex,
  writeCartToken,
} from "@/lib/site/shop/cart-cookie";
import {
  cartAddSchema,
  cartRemoveSchema,
  cartSchema,
  cartSetQuantitySchema,
  type Cart,
} from "@/lib/site/shop/cart-types";
import { readCached } from "@/lib/site/public/published-read";
import { allowed } from "@/lib/site/shop/rate-limit";
import { withCartImages } from "@/lib/site/shop/showcase-join";

const UNAVAILABLE_MESSAGE = "Indisponível no momento. Tente novamente mais tarde.";
const TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";
const CART_NOT_FOUND = "cart_not_found";

const MINUTE = "1 minute";
const HOUR = "1 hour";
const READ_PER_IP = 120;
const WRITE_PER_IP = 60;
const WRITE_PER_CART = 30;
const CREATE_PER_IP = 10;

type CartResult = Result<{ cart: Cart | null }>;

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : UNAVAILABLE_MESSAGE;

const isCartMissing = (error: unknown) => errorMessage(error).includes(CART_NOT_FOUND);

type Failed = Extract<CartResult, { ok: false }> & { missing: boolean };
type Called = { ok: true; cart: Cart } | Failed;

const tooMany: Failed = {
  ok: false,
  code: "unavailable",
  message: TOO_MANY_MESSAGE,
  missing: false,
};

const callCart = async (name: ServiceRpcName, args: Record<string, unknown>): Promise<Called> => {
  try {
    const raw = await serviceRpc(name, args);
    const parsed = parseOutput(cartSchema, raw, UNAVAILABLE_MESSAGE);
    if (!parsed.ok) return { ...parsed, missing: false };
    const read = await readCached();
    return {
      ok: true,
      cart: withCartImages(parsed.value, read.kind === "ok" ? read.site : null),
    };
  } catch (error) {
    return {
      ...fail({ message: errorMessage(error) }, UNAVAILABLE_MESSAGE),
      missing: isCartMissing(error),
    };
  }
};

const ipHashOf = async (): Promise<string | null> => {
  const ip = clientIp();
  return ip ? sha256Hex(ip) : null;
};

const toPublic = (result: Called | CartResult): CartResult => {
  if (result.ok) return result;
  return {
    ok: false,
    code: result.code,
    message: result.message,
    ...(result.fields ? { fields: result.fields } : {}),
  };
};

const hashOf = async (token: string) => byteaOf(await sha256Hex(token));

const createCart = async (marketId: string, ipHash: string) => {
  if (!(await allowed(`cart:new:${ipHash}`, CREATE_PER_IP, HOUR))) return tooMany;
  const token = newCartToken();
  const created = await callCart(ServiceRpc.ShopCartCreate, {
    p_token_hash: await hashOf(token),
    p_market: marketId,
  });
  return created.ok ? { ...created, token } : created;
};

type Mutation = {
  name: ServiceRpcName;
  args: Record<string, unknown>;
  createInMarket?: string;
};

const mutateExisting = async (token: string, { name, args }: Mutation): Promise<Called> => {
  const hash = await hashOf(token);
  if (!(await allowed(`cart:tok:${hash}`, WRITE_PER_CART, MINUTE))) return tooMany;
  const result = await callCart(name, { p_token_hash: hash, ...args });
  if (result.ok) writeCartToken(token, result.cart.expiresAt);
  if (!result.ok && result.missing) clearCartToken();
  return result;
};

type CartSession = { token: string | null };

const mutateInner = async (
  mutation: Mutation,
  session: CartSession,
): Promise<Called | CartResult> => {
  const { name, args, createInMarket } = mutation;
  if (!isSameOrigin()) return denied;
  const ipHash = await ipHashOf();
  if (!ipHash) return denied;
  if (!(await allowed(`cart:ip:${ipHash}`, WRITE_PER_IP, MINUTE))) return tooMany;

  const existing = session.token ? await mutateExisting(session.token, mutation) : null;
  if (existing && (existing.ok || !existing.missing)) return existing;
  session.token = null;
  if (!createInMarket) return existing ?? fail({ message: CART_NOT_FOUND });

  const created = await createCart(createInMarket, ipHash);
  if (!created.ok) return created;
  session.token = created.token;
  writeCartToken(created.token, created.cart.expiresAt);
  const result = await callCart(name, { p_token_hash: await hashOf(created.token), ...args });
  if (result.ok) writeCartToken(created.token, result.cart.expiresAt);
  return result;
};

const mutate = async (mutation: Mutation): Promise<CartResult> =>
  toPublic(await mutateInner(mutation, { token: readCartToken() }));

const addMutation = (marketId: string, variantId: string, quantity: number): Mutation => ({
  name: ServiceRpc.ShopCartAdd,
  args: { p_market: marketId, p_variant: variantId, p_quantity: quantity },
  createInMarket: marketId,
});

export const createCartLineAdder = () => {
  const session: CartSession = { token: readCartToken() };
  return async (marketId: string, variantId: string, quantity: number): Promise<CartResult> =>
    toPublic(await mutateInner(addMutation(marketId, variantId, quantity), session));
};

export const getCart = createServerFn({ method: "GET" }).handler(async (): Promise<CartResult> => {
  const token = readCartToken();
  if (!token) return { ok: true, cart: null };
  const ipHash = await ipHashOf();
  if (!ipHash) return denied;
  if (!(await allowed(`cart:read:${ipHash}`, READ_PER_IP, MINUTE))) return toPublic(tooMany);
  const result = await callCart(ServiceRpc.ShopCartGet, { p_token_hash: await hashOf(token) });
  if (result.ok) return result;
  if (result.missing) {
    clearCartToken();
    return { ok: true, cart: null };
  }
  return toPublic(result);
});

export const addToCart = createServerFn({ method: "POST" })
  .validator(cartAddSchema)
  .handler(({ data }) => mutate(addMutation(data.marketId, data.variantId, data.quantity)));

export const setCartQuantity = createServerFn({ method: "POST" })
  .validator(cartSetQuantitySchema)
  .handler(({ data }) =>
    mutate({
      name: ServiceRpc.ShopCartSetQuantity,
      args: { p_variant: data.variantId, p_quantity: data.quantity },
    }),
  );

export const removeCartItem = createServerFn({ method: "POST" })
  .validator(cartRemoveSchema)
  .handler(({ data }) =>
    mutate({ name: ServiceRpc.ShopCartRemove, args: { p_variant: data.variantId } }),
  );

export const clearCart = createServerFn({ method: "POST" }).handler(() =>
  mutate({ name: ServiceRpc.ShopCartClear, args: {} }),
);
