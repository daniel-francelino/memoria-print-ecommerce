import { z } from "zod";

export const AccountCodePurpose = {
  Login: "login",
  Reset: "reset",
  StepUp: "step_up",
  ChangeEmail: "change_email",
  LinkGoogle: "link_google",
} as const;
export type AccountCodePurpose = (typeof AccountCodePurpose)[keyof typeof AccountCodePurpose];

export const AccountNext = { Orders: "orders", SetPassword: "set_password", Done: "done" } as const;
export type AccountNext = (typeof AccountNext)[keyof typeof AccountNext];

export const AccountCredentialKind = {
  EmailCode: "email_code",
  Password: "password",
  OauthGoogle: "oauth_google",
} as const;
export type AccountCredentialKind =
  (typeof AccountCredentialKind)[keyof typeof AccountCredentialKind];

export const AccountCodeStatus = { Stored: "stored", Skipped: "skipped" } as const;
export const AccountVerifyStatus = { Ok: "ok", Invalid: "invalid" } as const;
export const AccountSessionStatus = { Ok: "ok", None: "none", Rotated: "rotated" } as const;

export const ACCOUNT_CODE_DEFAULT_TTL_MINUTES = 10;
export const ACCOUNT_DEFAULT_EMAIL_LOCALE = "pt";

export const accountCodeRequestMessage = (minutes: number) =>
  `Se o e-mail puder ser usado, enviámos um código. Vale por ${minutes} minutos.`;
export const ACCOUNT_INVALID_MESSAGE =
  "Não foi possível confirmar. Verifique o e-mail e o código e tente novamente.";
export const ACCOUNT_GENERIC_MESSAGE = "Não foi possível concluir agora. Tente novamente.";
export const ACCOUNT_PASSWORD_INVALID_MESSAGE =
  "E-mail ou palavra-passe incorretos. Tente mais tarde ou use um código enviado por e-mail.";
export const ACCOUNT_STEP_UP_REQUIRED_MESSAGE =
  "Confirme que é você para continuar. Use um código por e-mail ou a sua palavra-passe.";
export const ACCOUNT_STEP_UP_INVALID_MESSAGE =
  "Não foi possível confirmar. Verifique os dados e tente novamente.";
export const ACCOUNT_PASSWORD_TOO_SHORT_MESSAGE =
  "A palavra-passe precisa de pelo menos 10 caracteres.";
export const ACCOUNT_PASSWORD_TOO_LONG_MESSAGE =
  "A palavra-passe pode ter no máximo 128 caracteres.";
export const ACCOUNT_PASSWORD_COMMON_MESSAGE =
  "Essa palavra-passe é demasiado comum. Escolha outra, de preferência uma frase longa.";
export const ACCOUNT_PASSWORD_EMAIL_MESSAGE =
  "A palavra-passe não pode conter parte do seu e-mail.";
export const ACCOUNT_STEP_UP_SENT_MESSAGE = "Enviámos um código para o e-mail da sua conta.";

export const AccountPasswordIssue = {
  TooShort: "too_short",
  TooLong: "too_long",
  Common: "common",
  ContainsEmail: "contains_email",
} as const;
export type AccountPasswordIssue = (typeof AccountPasswordIssue)[keyof typeof AccountPasswordIssue];

export const AccountActionReason = {
  Policy: "policy",
  StepUpRequired: "step_up_required",
  Generic: "generic",
} as const;
export type AccountActionReason = (typeof AccountActionReason)[keyof typeof AccountActionReason];

export const AccountStatus = {
  Ok: "ok",
  Invalid: "invalid",
  StepUpRequired: "step_up_required",
} as const;

const EMAIL_MAX = 254;
const LOCALE_PATTERN = /^[a-z]{2}(-[A-Z]{2})?$/;
const CODE_PATTERN = /^[0-9]{6}$/;

const PASSWORD_MAX = 128;

const codePointCount = (value: string) => Array.from(value).length;

const passwordField = z
  .string()
  .min(1)
  .refine((value) => codePointCount(value) <= PASSWORD_MAX);

const email = z.string().trim().email().max(EMAIL_MAX);

export const accountCodeRequestSchema = z.object({
  email,
  purpose: z.enum([AccountCodePurpose.Login, AccountCodePurpose.Reset]),
  locale: z.string().regex(LOCALE_PATTERN).optional(),
});
export type AccountCodeRequest = z.infer<typeof accountCodeRequestSchema>;

export const accountCodeVerifySchema = z.object({
  email,
  code: z.string().trim().regex(CODE_PATTERN),
  purpose: z.enum([AccountCodePurpose.Login, AccountCodePurpose.Reset]),
});
export type AccountCodeVerify = z.infer<typeof accountCodeVerifySchema>;

export const accountPasswordSignInSchema = z.object({
  email,
  password: passwordField,
});
export type AccountPasswordSignIn = z.infer<typeof accountPasswordSignInSchema>;

export const setAccountPasswordSchema = z.object({
  newPassword: passwordField,
});
export type SetAccountPassword = z.infer<typeof setAccountPasswordSchema>;

export const requestStepUpSchema = z.object({});

export const verifyStepUpSchema = z.union([
  z.object({ code: z.string().trim().regex(CODE_PATTERN) }),
  z.object({ password: passwordField }),
]);
export type VerifyStepUp = z.infer<typeof verifyStepUpSchema>;

export const removeCredentialSchema = z.object({
  kind: z.enum([AccountCredentialKind.Password, AccountCredentialKind.OauthGoogle]),
});
export type RemoveCredential = z.infer<typeof removeCredentialSchema>;

export const accountCodeAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountCodeStatus.Stored),
    ttlMinutes: z.number().int().positive(),
    codeId: z.string().uuid(),
    expiresAt: z.string().datetime({ offset: true }),
    locale: z.string().regex(LOCALE_PATTERN),
  }),
  z.object({
    status: z.literal(AccountCodeStatus.Skipped),
    ttlMinutes: z.number().int().positive(),
  }),
]);

export const accountVerifyAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountVerifyStatus.Ok),
    sessionExpiresAt: z.string().datetime({ offset: true }),
    newAccount: z.boolean(),
  }),
  z.object({ status: z.literal(AccountVerifyStatus.Invalid), capped: z.boolean().optional() }),
]);

export const accountPasswordSignInAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountStatus.Ok),
    sessionExpiresAt: z.string().datetime({ offset: true }),
  }),
  z.object({ status: z.literal(AccountStatus.Invalid) }),
]);

export const accountRotateAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountStatus.Ok),
    sessionExpiresAt: z.string().datetime({ offset: true }),
  }),
  z.object({ status: z.literal(AccountStatus.Invalid) }),
  z.object({ status: z.literal(AccountStatus.StepUpRequired) }),
]);

export const accountStepUpAnswerSchema = z.union([
  z.object({ status: z.literal(AccountStatus.Ok) }),
  z.object({ status: z.literal(AccountStatus.Invalid), capped: z.boolean().optional() }),
]);

export const accountSessionAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountSessionStatus.Ok),
    email: z.string(),
    locale: z.string().nullable(),
    version: z.number().int(),
    name: z.string().nullable().default(null),
    firstName: z.string().nullable().default(null),
    lastName: z.string().nullable().default(null),
    phone: z.string().nullable().default(null),
    phoneCountry: z.string().nullable().default(null),
    credentials: z.array(z.nativeEnum(AccountCredentialKind)),
    stepUpActive: z.boolean(),
    expiresAt: z.string().datetime({ offset: true }),
  }),
  z.object({ status: z.literal(AccountSessionStatus.None) }),
  z.object({ status: z.literal(AccountSessionStatus.Rotated) }),
]);

export type AccountCodeOutcome = { ok: true; message: string } | { ok: false; message: string };

export type AccountVerifyResult =
  | { ok: true; next: AccountNext; token: string; expiresAt: string }
  | { ok: false; message: string };

export type AccountPasswordSignInResult =
  { ok: true; token: string; expiresAt: string } | { ok: false; message: string };

export type AccountActionOutcome =
  { ok: true } | { ok: false; reason: AccountActionReason; message: string };

export type AccountRotatingResult =
  | { ok: true; token: string; expiresAt: string }
  | { ok: false; reason: AccountActionReason; message: string };

export type AccountStepUpRequestOutcome = { ok: boolean; message: string };

export type AccountVerifyOutcome = { ok: true; next: AccountNext } | { ok: false; message: string };

export type AccountSessionView =
  | { signedIn: false }
  | {
      signedIn: true;
      email: string;
      locale: string | null;
      version: number;
      name: string | null;
      firstName: string | null;
      lastName: string | null;
      phone: string | null;
      phoneCountry: string | null;
      credentials: AccountCredentialKind[];
      stepUpActive: boolean;
    };

export type AccountSessionResult = { view: AccountSessionView; stale: boolean };
