import { z } from "zod";
import { productSlugsSchema, shopImageSchema } from "@/lib/site/shop/catalog-types";

export const ACCOUNT_FAVORITES_MAX = 50;

export const ACCOUNT_FAVORITES_ERROR_MESSAGE =
  "Não foi possível carregar os favoritos. Tente novamente.";
export const ACCOUNT_FAVORITES_SET_ERROR_MESSAGE = "Não foi possível guardar o favorito.";
export const ACCOUNT_FAVORITES_LIMIT_MESSAGE = "Atingiu o limite de favoritos.";
export const ACCOUNT_FAVORITES_GONE_MESSAGE = "Este print já não está disponível.";

export const AccountFavoritesStatus = {
  Ok: "ok",
  None: "none",
  Invalid: "invalid",
  NotFound: "not_found",
  Limit: "limit",
} as const;

export const AccountFavoritesFailure = {
  SetFailed: "account_favorites_set_failed",
  IdsFailed: "account_favorites_ids_failed",
  ListFailed: "account_favorites_list_failed",
  RateLimited: "account_favorites_rate_limited",
} as const;

export const setAccountFavoriteSchema = z.object({
  productId: z.string().uuid(),
  on: z.boolean(),
});
export type SetAccountFavorite = z.infer<typeof setAccountFavoriteSchema>;

export const listAccountFavoritesSchema = z.object({ marketId: z.string().uuid() });
export type ListAccountFavorites = z.infer<typeof listAccountFavoritesSchema>;

export const favoriteSetAnswerSchema = z.object({
  status: z.nativeEnum(AccountFavoritesStatus),
});

export const favoriteIdsAnswerSchema = z.union([
  z.object({ status: z.literal(AccountFavoritesStatus.Ok), ids: z.array(z.string().uuid()) }),
  z.object({ status: z.literal(AccountFavoritesStatus.None) }),
]);

export const favoriteAvailableRowSchema = z
  .object({
    productId: z.string().uuid(),
    available: z.literal(true),
    name: z.string(),
    fromPriceCents: z.number().int().min(1),
    variantCount: z.number().int().min(1),
    variantId: z.string().uuid().nullable(),
  })
  .strict();
export const favoriteUnavailableRowSchema = z
  .object({
    productId: z.string().uuid(),
    available: z.literal(false),
  })
  .strict();
export const favoriteRowSchema = z.discriminatedUnion("available", [
  favoriteAvailableRowSchema,
  favoriteUnavailableRowSchema,
]);
export type FavoriteRow = z.infer<typeof favoriteRowSchema>;

const favoriteItemExtras = {
  image: shopImageSchema.nullable(),
  slugs: productSlugsSchema,
};
export const favoriteItemSchema = z.discriminatedUnion("available", [
  favoriteAvailableRowSchema.extend(favoriteItemExtras),
  favoriteUnavailableRowSchema.extend(favoriteItemExtras),
]);
export type FavoriteItem = z.infer<typeof favoriteItemSchema>;
export type AvailableFavoriteItem = Extract<FavoriteItem, { available: true }>;

export const favoriteListAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountFavoritesStatus.Ok),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable(),
    items: z.array(favoriteRowSchema),
  }),
  z.object({ status: z.literal(AccountFavoritesStatus.None) }),
  z.object({ status: z.literal(AccountFavoritesStatus.Invalid) }),
]);

export type AccountFavoriteSetOutcome =
  { ok: true } | { ok: false; limit: boolean; message: string };

export type AccountFavoriteIdsOutcome =
  { ok: true; ids: string[] } | { ok: false; message: string };

export type AccountFavoritesOutcome =
  { ok: true; currency: string | null; items: FavoriteItem[] } | { ok: false; message: string };
