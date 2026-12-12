import { z } from "zod";
import { checkoutShipToShape, refineRegionRequired } from "@/lib/site/shop/checkout-types";

export const ACCOUNT_ADDRESSES_MAX = 5;
export const ACCOUNT_ADDRESS_LABEL_MAX = 40;
export const ACCOUNT_ADDRESS_VERSION_MAX = 1_000_000;

export const ACCOUNT_ADDRESSES_ERROR_MESSAGE =
  "Não foi possível carregar as moradas. Tente novamente.";
export const ACCOUNT_ADDRESSES_SAVE_ERROR_MESSAGE = "Não foi possível guardar a morada.";
export const ACCOUNT_ADDRESSES_LIMIT_MESSAGE = "Atingiu o limite de moradas.";
export const ACCOUNT_ADDRESSES_CONFLICT_MESSAGE = "Esta morada foi alterada entretanto.";
export const ACCOUNT_ADDRESSES_GONE_MESSAGE = "Esta morada já não existe.";

export const AccountAddressesStatus = {
  Ok: "ok",
  None: "none",
  Invalid: "invalid",
  NotFound: "not_found",
  Limit: "limit",
  Conflict: "conflict",
} as const;

export const AccountAddressesFailure = {
  ListFailed: "account_addresses_list_failed",
  CreateFailed: "account_addresses_create_failed",
  UpdateFailed: "account_addresses_update_failed",
  DeleteFailed: "account_addresses_delete_failed",
  SetDefaultFailed: "account_addresses_set_default_failed",
  RateLimited: "account_addresses_rate_limited",
} as const;

const hasControl = (value: string) =>
  [...value].some((char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127;
  });

export const POSTAL_PORTUGAL_ISSUE = "invalid_postal_portugal";
const PORTUGAL_COUNTRY = "PT";
const PORTUGAL_POSTAL = /^\d{4}-\d{3}$/;

export const accountAddressInputSchema = z
  .object({
    ...checkoutShipToShape,
    label: z
      .string()
      .trim()
      .max(ACCOUNT_ADDRESS_LABEL_MAX)
      .refine((value) => !hasControl(value), "invalid_characters")
      .optional(),
    country: checkoutShipToShape.country.refine(
      (value) => /^[A-Za-z]{2}$/.test(value),
      "invalid_country",
    ),
  })
  .superRefine(refineRegionRequired)
  .superRefine((value, context) => {
    if (value.country.toUpperCase() !== PORTUGAL_COUNTRY) return;
    if (PORTUGAL_POSTAL.test(value.postalCode)) return;
    context.addIssue({
      code: "custom",
      path: ["postalCode"],
      message: POSTAL_PORTUGAL_ISSUE,
    });
  });
export type AccountAddressInput = z.infer<typeof accountAddressInputSchema>;

export const updateAccountAddressSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int().min(1).max(ACCOUNT_ADDRESS_VERSION_MAX),
  address: accountAddressInputSchema,
});
export type UpdateAccountAddress = z.infer<typeof updateAccountAddressSchema>;

export const deleteAccountAddressSchema = z.object({ id: z.string().uuid() });
export type DeleteAccountAddress = z.infer<typeof deleteAccountAddressSchema>;

export const setDefaultAccountAddressSchema = z.object({ id: z.string().uuid() });
export type SetDefaultAccountAddress = z.infer<typeof setDefaultAccountAddressSchema>;

export const accountAddressSchema = z
  .object({
    id: z.string().uuid(),
    label: z.string().nullable(),
    name: z.string().nullable(),
    firstName: z.string().nullable().default(null),
    lastName: z.string().nullable().default(null),
    line1: z.string(),
    line2: z.string().nullable(),
    city: z.string(),
    region: z.string().nullable(),
    postalCode: z.string(),
    country: z.string().regex(/^[A-Z]{2}$/),
    version: z.number().int().min(1),
    isDefault: z.boolean(),
  })
  .strict();
export type AccountAddress = z.infer<typeof accountAddressSchema>;

export const addressListAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountAddressesStatus.Ok),
    items: z.array(accountAddressSchema),
  }),
  z.object({ status: z.literal(AccountAddressesStatus.None) }),
]);

export const addressItemAnswerSchema = z.union([
  z.object({ status: z.literal(AccountAddressesStatus.Ok), item: accountAddressSchema }),
  z.object({
    status: z.enum([
      AccountAddressesStatus.None,
      AccountAddressesStatus.Invalid,
      AccountAddressesStatus.NotFound,
      AccountAddressesStatus.Limit,
      AccountAddressesStatus.Conflict,
    ]),
  }),
]);

export const addressDeleteAnswerSchema = z.object({
  status: z.nativeEnum(AccountAddressesStatus),
});

export const addressSetDefaultAnswerSchema = z.object({
  status: z.nativeEnum(AccountAddressesStatus),
});

export const AccountAddressFailureKind = {
  Generic: "generic",
  Limit: "limit",
  Conflict: "conflict",
  Gone: "gone",
} as const;
export type AccountAddressFailureKind =
  (typeof AccountAddressFailureKind)[keyof typeof AccountAddressFailureKind];

export type AccountAddressesOutcome =
  { ok: true; items: AccountAddress[] } | { ok: false; message: string };

export type AccountAddressSaveOutcome =
  | { ok: true; item: AccountAddress }
  | { ok: false; kind: AccountAddressFailureKind; message: string };

export type AccountAddressDeleteOutcome = { ok: true } | { ok: false; message: string };

export type AccountAddressSetDefaultOutcome = { ok: true } | { ok: false; message: string };
