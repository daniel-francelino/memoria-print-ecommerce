import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";
import { PRIVACY_PATH } from "@/lib/shared/legal-paths";

export const FunnelEvent = {
  MarketSelected: "market_selected",
  ClosedCountrySeen: "closed_country_seen",
  WaitlistJoined: "waitlist_joined",
} as const;
export type FunnelEvent = ValueOf<typeof FunnelEvent>;

export const WaitlistStatus = { Joined: "joined" } as const;
export const FunnelStatus = { Recorded: "recorded", Skipped: "skipped" } as const;

export const WAITLIST_CONSENT_VERSION = "waitlist-v3";
export const WAITLIST_POLICY_URL = PRIVACY_PATH;
export const WAITLIST_POLICY_LABEL = "Política de privacidade";
export const WAITLIST_CONSENT_TEXTS: Record<string, string> = {
  "waitlist-v1":
    "Aceito guardar meu e-mail para ser avisada quando a loja chegar ao meu pa�s. Uso o e-mail s� para esse aviso e posso pedir a remo��o quando quiser.",
  "waitlist-v2":
    "Aceito que a Memoria Print guarde meu e-mail s� para me avisar quando a loja chegar ao meu pa�s. Guardamos o e-mail at� o aviso ou at� eu pedir a remo��o, o que vier primeiro, e posso pedir a remo��o a qualquer momento pelo link do e-mail de confirma��o.",
  "waitlist-v3":
    "Aceito que a Memoria Print guarde meu e-mail só para me avisar quando a loja chegar ao meu país. Guardamos o e-mail até o aviso ou até eu pedir a remoção, o que vier primeiro, e posso pedir a remoção a qualquer momento pelo link do e-mail de confirmação.",
};
export const WAITLIST_CONSENT_TEXT = WAITLIST_CONSENT_TEXTS[WAITLIST_CONSENT_VERSION] ?? "";

export const WAITLIST_COUNTRY_CODES = [
  "AR",
  "AU",
  "BO",
  "BR",
  "CA",
  "CH",
  "CL",
  "CO",
  "DK",
  "EC",
  "ES",
  "FR",
  "GB",
  "IE",
  "IT",
  "JP",
  "LU",
  "MX",
  "NL",
  "NO",
  "NZ",
  "PE",
  "PT",
  "PY",
  "SE",
  "US",
  "UY",
  "VE",
] as const;
export const SHOP_LOCALES = ["pt-BR", "pt-PT", "en", "es"] as const;

export const WAITLIST_JOINED_MESSAGE =
  "Anotado. Quando a loja chegar ao seu país, avisamos por e-mail.";
export const WAITLIST_INVALID_MESSAGE =
  "Não foi possível registrar. Confira o e-mail e o aviso e tente de novo.";
export const WAITLIST_CONFIRMED_MESSAGE = "Pronto, seu e-mail está confirmado.";
export const WAITLIST_FORGOTTEN_MESSAGE = "Pronto, removemos seu e-mail da lista de espera.";
export const WAITLIST_TOKEN_INVALID_MESSAGE =
  "Este link não vale mais. Entre na lista de novo para receber outro.";
export const CONSENT_GIVEN_MESSAGE = "Preferência salva.";
export const WAITLIST_TOO_MANY_MESSAGE = "Muitas tentativas. Aguarde um instante e tente de novo.";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const COUNTRY_CODES: readonly string[] = WAITLIST_COUNTRY_CODES;
const LOCALES: readonly string[] = SHOP_LOCALES;
const EMAIL_MAX = 254;

const country = z.string().refine((value) => COUNTRY_CODES.includes(value));
const locale = z.string().refine((value) => LOCALES.includes(value));

export const waitlistJoinSchema = z.object({
  email: z.string().trim().email().max(EMAIL_MAX),
  country,
  locale,
  consent: z.literal(true),
});
export type WaitlistJoin = z.infer<typeof waitlistJoinSchema>;

export const funnelEventSchema = z.object({
  event: z.nativeEnum(FunnelEvent),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  locale: locale.optional(),
});
export type FunnelEventInput = z.infer<typeof funnelEventSchema>;

export type WaitlistOutcome = { ok: true; message: string } | { ok: false; message: string };
export const waitlistTokenSchema = z.object({ token: z.string().regex(TOKEN_PATTERN) });
export type WaitlistTokenOutcome = { ok: true; message: string } | { ok: false; message: string };

export type FunnelOutcome = { ok: boolean };
