import { z } from "zod";
import { AccountSecurityEventKind } from "@/lib/site/shop/account/account-sessions";
import {
  AccountCredentialKind,
  AccountStatus,
  type AccountActionReason,
} from "@/lib/site/shop/account/account-types";

export const DATA_EXPORT_FORMAT = "memoria-print-account-export";
export const DATA_EXPORT_VERSION = 1;
export const DATA_EXPORT_FILE_PREFIX = "memoria-print-data-";
export const DATA_EXPORT_FILE_EXTENSION = ".json";
export const DATA_EXPORT_INDENT = 2;
export const DATA_EXPORT_ORDERS_MAX = 500;
export const DATA_EXPORT_EVENTS_MAX = 50;
export const DATA_EXPORT_SESSIONS_MAX = 200;
export const DATA_EXPORT_FAVORITES_MAX = 200;
export const DATA_EXPORT_ADDRESSES_MAX = 20;
const DATE_LENGTH = 10;

export const AccountDataExportFailure = {
  Failed: "account_data_export_failed",
  RateLimited: "account_data_export_rate_limited",
  InvalidShape: "account_data_export_invalid_shape",
} as const;

export const ACCOUNT_DATA_EXPORT_ERROR_MESSAGE =
  "Não foi possível preparar o ficheiro. Tente novamente mais tarde.";

const isoDate = z.string().datetime({ offset: true });
const text = z.string().max(500);
const currency = z.string().regex(/^[A-Z]{3}$/);
const country = z.string().regex(/^[A-Z]{2}$/);
const language = z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/);

const accountSchema = z
  .object({
    email: z.string().email().max(254),
    language: language.nullable(),
    createdAt: isoDate,
    lastLoginAt: isoDate.nullable(),
  })
  .strict();

const sessionSchema = z
  .object({
    label: z.string().max(80).nullable(),
    country: country.nullable(),
    createdAt: isoDate,
    lastSeenAt: isoDate,
    current: z.boolean(),
  })
  .strict();

const eventSchema = z
  .object({ kind: z.nativeEnum(AccountSecurityEventKind), createdAt: isoDate })
  .strict();

const orderSchema = z
  .object({
    number: z.string().min(1).max(40),
    status: z.string().min(1).max(40),
    createdAt: isoDate,
    currency,
    totalCents: z.number().int().min(0),
    itemCount: z.number().int().min(0),
  })
  .strict();

const favoriteSchema = z
  .object({ productId: z.string().uuid(), name: text, savedAt: isoDate })
  .strict();

const addressSchema = z
  .object({
    label: z.string().max(40).nullable(),
    name: z.string().max(120),
    line1: z.string().max(120),
    line2: z.string().max(120).nullable(),
    city: z.string().max(80),
    region: z.string().max(80).nullable(),
    postalCode: z.string().max(20),
    country,
    createdAt: isoDate,
  })
  .strict();

export const accountDataExportSchema = z
  .object({
    format: z.literal(DATA_EXPORT_FORMAT),
    version: z.literal(DATA_EXPORT_VERSION),
    exportedAt: isoDate,
    account: accountSchema,
    signInMethods: z.array(z.nativeEnum(AccountCredentialKind)).max(3),
    sessions: z.array(sessionSchema).max(DATA_EXPORT_SESSIONS_MAX),
    securityEvents: z.array(eventSchema).max(DATA_EXPORT_EVENTS_MAX),
    orders: z
      .object({
        items: z.array(orderSchema).max(DATA_EXPORT_ORDERS_MAX),
        truncated: z.boolean(),
      })
      .strict(),
    favorites: z.array(favoriteSchema).max(DATA_EXPORT_FAVORITES_MAX),
    addresses: z.array(addressSchema).max(DATA_EXPORT_ADDRESSES_MAX),
  })
  .strict();
export type AccountDataExport = z.infer<typeof accountDataExportSchema>;

export const accountDataExportAnswerSchema = z.union([
  z.object({ status: z.literal(AccountStatus.Ok), export: accountDataExportSchema }),
  z.object({ status: z.literal(AccountStatus.Invalid) }),
  z.object({ status: z.literal(AccountStatus.StepUpRequired) }),
]);

export const accountDataExportFilename = (now: number): string =>
  `${DATA_EXPORT_FILE_PREFIX}${new Date(now).toISOString().slice(0, DATE_LENGTH)}${DATA_EXPORT_FILE_EXTENSION}`;

export type AccountDataExportOutcome =
  | { ok: true; filename: string; content: string }
  | { ok: false; reason: AccountActionReason; message: string };
