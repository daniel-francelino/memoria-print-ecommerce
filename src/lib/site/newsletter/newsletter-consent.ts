import { NewsletterLocale } from "@/lib/site/newsletter/newsletter-types";
import { PRIVACY_PATH } from "@/lib/shared/legal-paths";

export const NEWSLETTER_CONSENT_VERSION = "newsletter-v2";
export const NEWSLETTER_POLICY_URL = PRIVACY_PATH;

export const NEWSLETTER_CONSENT_TEXTS: Record<string, Record<NewsletterLocale, string>> = {
  "newsletter-v1": {
    [NewsletterLocale.PtPt]:
      "Aceito receber novidades da Memoria Print por e-mail. Posso cancelar a qualquer momento, com um clique em qualquer mensagem, e pedir o apagamento do meu e-mail quando quiser.",
    [NewsletterLocale.En]:
      "I agree to receive news from Memoria Print by email. I can cancel at any time with one click in any message and ask for my email to be deleted whenever I want.",
    [NewsletterLocale.Es]:
      "Acepto recibir novedades de Memoria Print por correo electrónico. Puedo darme de baja en cualquier momento con un clic en cualquier mensaje y pedir que borren mi correo cuando quiera.",
  },
  "newsletter-v2": {
    [NewsletterLocale.PtPt]:
      "Aceito receber novidades da Memoria Print por e-mail. Posso cancelar quando quiser.",
    [NewsletterLocale.En]:
      "I agree to receive news from Memoria Print by email. I can cancel whenever I want.",
    [NewsletterLocale.Es]:
      "Acepto recibir novedades de Memoria Print por correo electrónico. Puedo darme de baja cuando quiera.",
  },
};

export const NEWSLETTER_CONSENT_TEXT: Record<NewsletterLocale, string> = {
  [NewsletterLocale.PtPt]:
    NEWSLETTER_CONSENT_TEXTS[NEWSLETTER_CONSENT_VERSION]?.[NewsletterLocale.PtPt] ?? "",
  [NewsletterLocale.En]:
    NEWSLETTER_CONSENT_TEXTS[NEWSLETTER_CONSENT_VERSION]?.[NewsletterLocale.En] ?? "",
  [NewsletterLocale.Es]:
    NEWSLETTER_CONSENT_TEXTS[NEWSLETTER_CONSENT_VERSION]?.[NewsletterLocale.Es] ?? "",
};
