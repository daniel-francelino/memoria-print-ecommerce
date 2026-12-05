import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Input } from "@/components/shared/ui/input";
import { Label } from "@/components/shared/ui/label";
import { LegalLink } from "@/components/site/shop/legal-link";
import { FadeIn } from "@/components/site/motion/fade-in";
import { useRender } from "@/hooks/site/render/use-render";
import type { Language } from "@/lib/shared/content/types";
import { LegalPage } from "@/lib/shared/legal-paths";
import { NEWSLETTER_CONSENT_TEXT } from "@/lib/site/newsletter/newsletter-consent";
import { joinNewsletter } from "@/lib/site/newsletter/newsletter.functions";

export type NewsletterTexts = {
  title: string;
  text: string;
  buttonLabel: string;
  successText: string;
  errorText: string;
  tooManyText: string;
};

type NewsletterLocale = "pt-PT" | "en" | "es";

type FormState = "idle" | "sending" | "sent" | "invalid" | "rate_limited" | "failed";

const LOCALES: Record<Language, NewsletterLocale> = { pt: "pt-PT", en: "en", es: "es" };

const REQUIRED_KEYS = [
  "title",
  "text",
  "buttonLabel",
  "successText",
  "errorText",
  "tooManyText",
] as const satisfies readonly (keyof NewsletterTexts)[];

const FIELD_IDS = {
  email: "newsletter-email",
  emailError: "newsletter-email-error",
  consent: "newsletter-consent",
  hint: "newsletter-submit-hint",
  honeypot: "newsletter-website",
  title: "newsletter-title",
} as const;

const HONEYPOT_NAME = "website";

const SECTION_CLASS = "px-6 py-12 sm:py-16";
const CARD_CLASS =
  "mx-auto max-w-3xl rounded-3xl border border-borda bg-areia-clara px-6 py-10 text-center sm:px-12 sm:py-14";
const TITLE_CLASS = "font-display text-3xl text-tinta sm:text-4xl";

const emailSchema = z.string().trim().email().max(254);

const FORM_TEXTS: Record<
  Language,
  {
    email: string;
    emailInvalid: string;
    sending: string;
    hint: string;
    preview: string;
    policy: string;
    opensNewTab: string;
  }
> = {
  pt: {
    email: "O seu e-mail",
    emailInvalid: "Indique um e-mail válido.",
    sending: "A enviar…",
    hint: "Indique um e-mail válido e aceite o consentimento para subscrever.",
    preview: "Na pré-visualização a subscrição fica desligada.",
    policy: "Política de privacidade",
    opensNewTab: "(abre noutro separador)",
  },
  en: {
    email: "Your e-mail",
    emailInvalid: "Enter a valid e-mail.",
    sending: "Sending…",
    hint: "Enter a valid e-mail and tick the consent box to subscribe.",
    preview: "Subscribing is turned off in the preview.",
    policy: "Privacy policy",
    opensNewTab: "(opens in a new tab)",
  },
  es: {
    email: "Tu e-mail",
    emailInvalid: "Indica un e-mail válido.",
    sending: "Enviando…",
    hint: "Indica un e-mail válido y marca el consentimiento para suscribirte.",
    preview: "En la vista previa la suscripción está desactivada.",
    policy: "Política de privacidad",
    opensNewTab: "(se abre en otra pestaña)",
  },
};

const isNewsletterComplete = (t: Partial<NewsletterTexts>) =>
  REQUIRED_KEYS.every((key) => Boolean(t[key]?.trim()));

export function NewsletterSection({ t }: { t: NewsletterTexts }) {
  const { language } = useRender();
  const texts = FORM_TEXTS[language];
  const locale = LOCALES[language];
  const inPreview = typeof window !== "undefined" && window.location.pathname.startsWith("/admin");
  const [email, setEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [consent, setConsent] = useState(false);
  const [touched, setTouched] = useState(false);
  const [state, setState] = useState<FormState>("idle");
  const statusRef = useRef<HTMLParagraphElement>(null);

  const emailValid = emailSchema.safeParse(email).success;
  const emailError = touched && !emailValid ? texts.emailInvalid : null;
  const busy = state === "sending";
  const ready = emailValid && consent && !busy && !inPreview;

  useEffect(() => {
    if (state === "sent") statusRef.current?.focus();
  }, [state]);

  if (!isNewsletterComplete(t)) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!ready) return;
    setState("sending");
    try {
      const result = await joinNewsletter({
        data: { email: email.trim(), locale, consent: true, website: honeypot },
      });
      setState(result.status === "sent" ? "sent" : result.status);
    } catch {
      setState("failed");
    }
  };

  if (state === "sent") {
    return (
      <section className={SECTION_CLASS} aria-labelledby={FIELD_IDS.title}>
        <div className={CARD_CLASS}>
          <h2 id={FIELD_IDS.title} className={TITLE_CLASS}>
            {t.title}
          </h2>
          <p
            ref={statusRef}
            tabIndex={-1}
            role="status"
            className="mt-4 text-base text-tinta focus-visible:outline-none"
          >
            {t.successText}
          </p>
        </div>
      </section>
    );
  }

  const problem =
    state === "rate_limited"
      ? t.tooManyText
      : state === "invalid" || state === "failed"
        ? t.errorText
        : null;
  const describedBy = [emailError ? FIELD_IDS.emailError : null, ready ? null : FIELD_IDS.hint]
    .filter(Boolean)
    .join(" ");

  return (
    <section className={SECTION_CLASS} aria-labelledby={FIELD_IDS.title}>
      <FadeIn className={CARD_CLASS}>
        <h2 id={FIELD_IDS.title} className={TITLE_CLASS}>
          {t.title}
        </h2>
        <p className="mx-auto mt-3 max-w-md text-base text-tinta-suave">{t.text}</p>
        <form
          onSubmit={submit}
          noValidate
          aria-busy={busy}
          className="mx-auto mt-8 flex max-w-lg flex-col gap-4 text-left"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor={FIELD_IDS.email} className="sr-only">
              {texts.email}
            </Label>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                id={FIELD_IDS.email}
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder={texts.email}
                required
                disabled={busy}
                className="min-h-12 flex-1 rounded-full bg-areia px-5"
                aria-invalid={emailError ? true : undefined}
                aria-describedby={emailError ? FIELD_IDS.emailError : undefined}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                onBlur={() => setTouched(true)}
              />
              <Button
                type="submit"
                disabled={!ready}
                aria-describedby={describedBy || undefined}
                className="min-h-12 rounded-full px-8"
              >
                {busy ? texts.sending : t.buttonLabel}
              </Button>
            </div>
            {emailError ? (
              <p id={FIELD_IDS.emailError} className="px-2 text-sm text-terracota-escura">
                {emailError}
              </p>
            ) : null}
          </div>
          <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden="true">
            <label htmlFor={FIELD_IDS.honeypot}>{HONEYPOT_NAME}</label>
            <input
              id={FIELD_IDS.honeypot}
              name={HONEYPOT_NAME}
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(event) => setHoneypot(event.target.value)}
            />
          </div>
          <div className="relative flex items-start gap-3 px-2">
            <Checkbox
              id={FIELD_IDS.consent}
              checked={consent}
              disabled={busy}
              onCheckedChange={(value) => setConsent(value === true)}
              className="mt-3.5 after:absolute after:-inset-3 after:content-['']"
            />
            <Label
              htmlFor={FIELD_IDS.consent}
              className="min-h-11 text-xs font-normal leading-relaxed text-tinta-suave"
            >
              {NEWSLETTER_CONSENT_TEXT[locale]}{" "}
              <LegalLink page={LegalPage.Privacy} newTab>
                {texts.policy}
                <span className="sr-only"> {texts.opensNewTab}</span>
              </LegalLink>
            </Label>
          </div>
          {problem ? (
            <p role="alert" className="px-2 text-sm text-terracota-escura">
              {problem}
            </p>
          ) : null}
          {ready ? null : (
            <p id={FIELD_IDS.hint} className="px-2 text-xs text-tinta-suave">
              {inPreview ? texts.preview : texts.hint}
            </p>
          )}
        </form>
      </FadeIn>
    </section>
  );
}
