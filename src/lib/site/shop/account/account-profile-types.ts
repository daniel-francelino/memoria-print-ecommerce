import { z } from "zod";
import { ADDRESS_NAME_MAX } from "@/lib/shared/address/recipient-rules";
import { isPhoneCountry, isPlausiblePhone, phoneMatchesCountry } from "@/lib/shared/phone";

export const PROFILE_NAME_MAX = ADDRESS_NAME_MAX;
export const PROFILE_VERSION_MAX = 2_147_483_647;

const E164_PATTERN = /^\+[1-9][0-9]{6,14}$/;
const FIELD_NAME_PHONE_COUNTRY = "phoneCountry";
const FIELD_NAME_FIRST = "firstName";
const LAST_NEEDS_FIRST = "last_name_needs_first";

export const ACCOUNT_PROFILE_SAVE_ERROR_MESSAGE = "Não foi possível guardar os dados.";
export const ACCOUNT_PROFILE_INVALID_MESSAGE =
  "Verifique o nome, o apelido e o telemóvel e tente novamente.";
export const ACCOUNT_PROFILE_CONFLICT_MESSAGE =
  "Os seus dados foram alterados entretanto. Recarregue e tente novamente.";

export const AccountProfileStatus = {
  Ok: "ok",
  None: "none",
  Invalid: "invalid",
  Conflict: "conflict",
} as const;

export const AccountProfileFailure = {
  SaveFailed: "account_profile_save_failed",
  RateLimited: "account_profile_rate_limited",
} as const;

export const AccountProfileFailureKind = {
  Generic: "generic",
  Invalid: "invalid",
  Conflict: "conflict",
} as const;
export type AccountProfileFailureKind =
  (typeof AccountProfileFailureKind)[keyof typeof AccountProfileFailureKind];

const FORBIDDEN_NAME_CHARS =
  /[\p{Cc}\p{Cf}\u00AD\u2028\u2029\u202A-\u202E\u2066-\u2069\u200B-\u200F\u2060-\u2064\uFEFF]/u;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const NAME_NORMALIZATION = "NFC";

const blankToNull = (value: string) => (value === "" ? null : value);

const nameField = z
  .string()
  .nullable()
  .transform((value) =>
    value === null ? null : blankToNull(value.normalize(NAME_NORMALIZATION).trim()),
  )
  .refine((value) => value === null || [...value].length <= PROFILE_NAME_MAX, "name_too_long")
  .refine((value) => value === null || !FORBIDDEN_NAME_CHARS.test(value), "invalid_characters")
  .refine((value) => value === null || LETTER_OR_DIGIT.test(value), "name_without_letter");

const phoneField = z
  .string()
  .nullable()
  .transform((value) => (value === null ? null : blankToNull(value.trim())))
  .refine((value) => value === null || (E164_PATTERN.test(value) && isPlausiblePhone(value)), {
    message: "invalid_phone",
  });

const phoneCountryField = z
  .string()
  .nullable()
  .transform((value) => (value === null ? null : blankToNull(value.trim().toUpperCase())))
  .refine((value) => value === null || /^[A-Z]{2}$/.test(value), "invalid_country")
  .refine((value) => value === null || isPhoneCountry(value), "invalid_country");

export const accountProfileInputSchema = z
  .object({
    version: z.number().int().min(1).max(PROFILE_VERSION_MAX),
    firstName: nameField,
    lastName: nameField,
    phone: phoneField,
    phoneCountry: phoneCountryField,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.lastName !== null && value.firstName === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: LAST_NEEDS_FIRST,
        path: [FIELD_NAME_FIRST],
      });
    }
    if ((value.phone === null) !== (value.phoneCountry === null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "phone_country_pair",
        path: [FIELD_NAME_PHONE_COUNTRY],
      });
      return;
    }
    const mismatch =
      value.phone !== null &&
      value.phoneCountry !== null &&
      !phoneMatchesCountry(value.phone, value.phoneCountry);
    if (mismatch) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "phone_country_mismatch",
        path: [FIELD_NAME_PHONE_COUNTRY],
      });
    }
  });
export type AccountProfileInput = z.infer<typeof accountProfileInputSchema>;

export type AccountProfile = {
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  phoneCountry: string | null;
};

export const accountProfileAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountProfileStatus.Ok),
    version: z.number().int().min(1),
    name: z.string().nullable().default(null),
    firstName: z.string().nullable().default(null),
    lastName: z.string().nullable().default(null),
    phone: z.string().nullable(),
    phoneCountry: z.string().nullable(),
  }),
  z.object({
    status: z.literal(AccountProfileStatus.Conflict),
    version: z.number().int().min(1).optional(),
  }),
  z.object({
    status: z.enum([AccountProfileStatus.None, AccountProfileStatus.Invalid]),
  }),
]);

export type AccountProfileOutcome =
  | { ok: true; version: number; profile: AccountProfile }
  | { ok: false; kind: AccountProfileFailureKind; message: string; version?: number };
