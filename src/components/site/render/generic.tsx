import { CircleCheck, Instagram, Mail, Send } from "lucide-react";
import { useState, type FormEvent } from "react";

import { WhatsAppIcon } from "@/components/shared/icons/whatsapp-icon";
import { DoodleDots, DoodleWave } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import { submitCustomRequest } from "@/lib/site/public/public.functions";
import { submitCustomRequestSchema } from "@/lib/shared/content/schemas";
import type { Link } from "@/lib/shared/content/link";
import type { RichDoc } from "@/lib/shared/content/richtext";
import type { Accent, Language, PublishedFair } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";

import { useRender } from "./context";
import { RichTextView } from "./rich-text";

type Localized = Record<string, unknown>;

const str = (value: unknown) => (typeof value === "string" ? value : "");

/** Days of an edition, in the visitor's language: «12–14 de dezembro de 2026». */
const fairDates = (fair: PublishedFair, language: Language) => {
  const locale = language === "pt" ? "pt-PT" : language === "es" ? "es-ES" : "en-GB";
  const start = new Date(`${fair.startsOn}T12:00:00`);
  const end = new Date(`${fair.endsOn}T12:00:00`);
  const format = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return fair.startsOn === fair.endsOn ? format.format(start) : format.formatRange(start, end);
};

/** What a colour of the palette is used for on a filled panel: the panel, its text and its button. */
const PANEL: Record<Accent, { panel: string; button: string; doodle: string }> = {
  terracota: {
    panel: "bg-terracota text-areia",
    button: "bg-areia text-terracota-escura hover:bg-areia-clara",
    doodle: "text-areia/70",
  },
  azul: {
    panel: "bg-azul text-areia",
    button: "bg-areia text-azul hover:bg-areia-clara",
    doodle: "text-areia/70",
  },
  cacto: {
    panel: "bg-cacto text-areia",
    button: "bg-areia text-cacto hover:bg-areia-clara",
    doodle: "text-areia/70",
  },
  amarelo: {
    panel: "bg-amarelo text-tinta",
    button: "bg-tinta text-areia hover:bg-tinta/90",
    doodle: "text-tinta/60",
  },
  argila: {
    panel: "bg-argila text-areia",
    button: "bg-areia text-tinta hover:bg-areia-clara",
    doodle: "text-areia/70",
  },
};

const EDGE: Record<Accent, string> = {
  terracota: "border-terracota",
  azul: "border-azul",
  cacto: "border-cacto",
  amarelo: "border-amarelo",
  argila: "border-argila",
};

const DOODLE: Record<Accent, string> = {
  terracota: "text-terracota",
  azul: "text-azul",
  cacto: "text-cacto",
  amarelo: "text-amarelo",
  argila: "text-argila",
};

function Picture({ url, alt, className }: { url: string | null; alt: string; className: string }) {
  return url ? (
    <img src={url} alt={alt} loading="lazy" className={cn("object-cover", className)} />
  ) : (
    <div
      role="img"
      aria-label={alt || "Imagem por escolher"}
      className={cn(
        "flex items-center justify-center bg-areia-escura text-sm text-tinta-suave",
        className,
      )}
    >
      Imagem por escolher
    </div>
  );
}

function Heading({ eyebrow, heading }: { eyebrow?: string; heading: string }) {
  return (
    <>
      {eyebrow ? <p className="font-hand text-2xl text-terracota-escura">{eyebrow}</p> : null}
      {heading ? (
        <h2 className="font-display text-3xl leading-tight font-semibold text-tinta sm:text-4xl">
          {heading}
        </h2>
      ) : null}
    </>
  );
}

export function TextSection({ t }: { t: Localized }) {
  const paragraphs = (t["paragraphs"] as string[] | undefined) ?? [];
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-3xl space-y-5">
        <Heading eyebrow={str(t["eyebrow"])} heading={str(t["heading"])} />
        {paragraphs.map((paragraph, index) => (
          <p key={index} className="text-base leading-relaxed text-tinta-suave">
            {paragraph}
          </p>
        ))}
      </FadeIn>
    </section>
  );
}

export function RichTextSection({ t }: { t: Localized }) {
  const { resolve, pictureOf } = useRender();
  const wide = t["width"] === "wide";
  return (
    <section className="px-6 py-16">
      <FadeIn className={cn("mx-auto", wide ? "max-w-5xl" : "max-w-3xl")}>
        {str(t["eyebrow"]) ? (
          <p className="font-hand text-2xl text-terracota-escura">{str(t["eyebrow"])}</p>
        ) : null}
        <RichTextView doc={t["body"] as RichDoc} ctx={{ resolve, pictureOf }} />
      </FadeIn>
    </section>
  );
}

export function ImageText({ t }: { t: Localized }) {
  const { pictureOf } = useRender();
  const right = t["side"] === "right";
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto grid max-w-5xl items-center gap-8 md:grid-cols-2 md:gap-12">
        <Picture
          url={pictureOf(t["image"] as { versionId: string } | null)}
          alt={str(t["alt"])}
          className={cn("aspect-[4/5] w-full rounded-[2rem]", right && "md:order-2")}
        />
        <div className="space-y-4">
          <Heading heading={str(t["heading"])} />
          <p className="whitespace-pre-line text-base leading-relaxed text-tinta-suave">
            {str(t["text"])}
          </p>
        </div>
      </FadeIn>
    </section>
  );
}

export function Gallery({ t }: { t: Localized }) {
  const { pictureOf } = useRender();
  const images =
    (t["images"] as { image: { versionId: string } | null; alt: string }[] | undefined) ?? [];
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-6xl space-y-8">
        {str(t["heading"]) ? (
          <div className="text-center">
            <Heading heading={str(t["heading"])} />
          </div>
        ) : null}
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {images.map((item, index) => (
            <li key={index}>
              <Picture
                url={pictureOf(item.image)}
                alt={item.alt}
                className="aspect-square w-full rounded-2xl"
              />
            </li>
          ))}
        </ul>
      </FadeIn>
    </section>
  );
}

export function CardsGrid({ t, accent }: { t: Localized; accent: Accent }) {
  const { resolve, pictureOf } = useRender();
  const cards =
    (t["cards"] as
      | {
          image: { versionId: string } | null;
          imageAlt: string;
          title: string;
          text: string;
          link: Link | null;
        }[]
      | undefined) ?? [];
  const columns = Number(t["columns"]) || 3;
  const grid =
    columns === 2
      ? "sm:grid-cols-2"
      : columns === 4
        ? "sm:grid-cols-2 lg:grid-cols-4"
        : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-6xl space-y-8">
        {str(t["heading"]) ? (
          <div className="text-center">
            <Heading heading={str(t["heading"])} />
          </div>
        ) : null}
        <ul className={cn("grid gap-5", grid)}>
          {cards.map((card, index) => {
            const link = resolve(card.link);
            const body = (
              <>
                {card.image ? (
                  <Picture
                    url={pictureOf(card.image)}
                    alt={card.imageAlt}
                    className="aspect-[4/3] w-full"
                  />
                ) : null}
                <div className="p-5">
                  <h3 className="font-display text-xl font-semibold text-tinta">{card.title}</h3>
                  {card.text ? (
                    <p className="mt-2 text-sm leading-relaxed text-tinta-suave">{card.text}</p>
                  ) : null}
                </div>
              </>
            );
            const shell = cn(
              "block overflow-hidden rounded-2xl border border-borda border-t-4 bg-areia-clara",
              EDGE[accent],
            );
            return (
              <li key={index}>
                {link ? (
                  <a
                    href={link.href}
                    {...(link.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    className={cn(shell, "transition-transform hover:-translate-y-1")}
                  >
                    {body}
                  </a>
                ) : (
                  <div className={shell}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </FadeIn>
    </section>
  );
}

export function Invite({ t, accent }: { t: Localized; accent: Accent }) {
  const { resolve } = useRender();
  const link = resolve(t["link"] as Link | null);
  const style = PANEL[accent];
  return (
    <section className="px-6 py-16">
      <FadeIn
        className={cn("mx-auto max-w-4xl rounded-[2.5rem] px-8 py-16 text-center", style.panel)}
      >
        <DoodleWave className={cn("mx-auto w-20", style.doodle)} />
        <h2 className="mt-6 font-display text-3xl leading-tight font-semibold sm:text-4xl">
          {str(t["heading"])}
        </h2>
        {str(t["text"]) ? (
          <p className="mx-auto mt-4 max-w-lg opacity-90">{str(t["text"])}</p>
        ) : null}
        {link ? (
          <a
            href={link.href}
            {...(link.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className={cn(
              "mt-8 inline-block rounded-full px-8 py-3.5 text-base font-semibold transition-colors",
              style.button,
            )}
          >
            {str(t["button"])}
          </a>
        ) : null}
      </FadeIn>
    </section>
  );
}

export function ContactBlock({ t }: { t: Localized }) {
  const { site } = useRender();
  const { whatsapp, email } = site.contacts;
  const instagram = site.social.instagram;
  const button =
    "inline-flex items-center gap-2 rounded-full border border-borda bg-areia-clara px-5 py-3 text-sm font-semibold text-tinta transition-colors hover:border-terracota hover:text-terracota-escura";
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-3xl space-y-5 text-center">
        <Heading heading={str(t["heading"])} />
        {str(t["text"]) ? <p className="text-tinta-suave">{str(t["text"])}</p> : null}
        <div className="flex flex-wrap items-center justify-center gap-3">
          {t["showWhatsapp"] !== false && whatsapp ? (
            <a
              href={`https://wa.me/${whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className={button}
            >
              <WhatsAppIcon className="size-4" />
              WhatsApp
            </a>
          ) : null}
          {t["showEmail"] !== false && email ? (
            <a href={`mailto:${email}`} className={button}>
              <Mail className="size-4" aria-hidden />
              {email}
            </a>
          ) : null}
          {t["showInstagram"] !== false && instagram ? (
            <a href={instagram} target="_blank" rel="noopener noreferrer" className={button}>
              <Instagram className="size-4" aria-hidden />
              Instagram
            </a>
          ) : null}
        </div>
      </FadeIn>
    </section>
  );
}

export function Faq({ t }: { t: Localized }) {
  const items = (t["items"] as { question: string; answer: string }[] | undefined) ?? [];
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-3xl space-y-6">
        <Heading heading={str(t["heading"])} />
        <div className="divide-y divide-borda rounded-2xl border border-borda bg-areia-clara">
          {items.map((item, index) => (
            <details key={index} className="group px-5 py-4">
              <summary className="cursor-pointer list-none font-medium text-tinta marker:hidden">
                <span className="flex items-center justify-between gap-4">
                  {item.question}
                  <span
                    aria-hidden
                    className="text-terracota transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-tinta-suave">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </FadeIn>
    </section>
  );
}

export function Fairs({ t }: { t: Localized }) {
  const { site, language } = useRender();
  const fairs = site.fairs;
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-4xl space-y-6">
        <Heading heading={str(t["heading"])} />
        {str(t["text"]) ? <p className="text-tinta-suave">{str(t["text"])}</p> : null}
        {fairs.length === 0 ? (
          <p className="rounded-2xl bg-areia-clara px-5 py-6 text-tinta-suave">{str(t["empty"])}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {fairs.map((fair) => (
              <li key={fair.id} className="rounded-2xl border border-borda bg-areia-clara p-5">
                <p className="font-hand text-xl text-terracota-escura">
                  {fairDates(fair, language)}
                </p>
                <p className="mt-1 font-display text-xl font-semibold text-tinta">{fair.name}</p>
                {fair.place ? <p className="mt-1 text-sm text-tinta-suave">{fair.place}</p> : null}
                {fair.note[language] ? (
                  <p className="mt-2 text-sm text-tinta-suave">{fair.note[language]}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </FadeIn>
    </section>
  );
}

export function Divider({ t, accent }: { t: Localized; accent: Accent }) {
  const style = str(t["style"]);
  return (
    <div className="flex justify-center px-6 py-8" aria-hidden>
      {style === "dots" ? (
        <DoodleDots className={cn("w-14", DOODLE[accent])} />
      ) : style === "line" ? (
        <hr className="w-full max-w-5xl border-borda" />
      ) : (
        <DoodleWave className={cn("w-20", DOODLE[accent])} />
      )}
    </div>
  );
}

const FORM_TEXTS: Record<
  Language,
  {
    name: string;
    email: string;
    phone: string;
    print: string;
    printHint: string;
    message: string;
    messageHint: string;
    consent: string;
    send: string;
    sending: string;
    success: string;
    failed: string;
    preview: string;
  }
> = {
  pt: {
    name: "O seu nome",
    email: "Email",
    phone: "Telefone ou WhatsApp",
    print: "Print que lhe interessou (opcional)",
    printHint: "Se viu um print no site, diga qual.",
    message: "A memória que quer guardar",
    messageHint: "Conte um pouco: o lugar, a pessoa, o momento.",
    consent: "Autorizo a Memoria Print a usar estes dados para responder ao meu pedido.",
    send: "Enviar pedido",
    sending: "A enviar…",
    success: "Recebemos o seu pedido. Vamos responder em breve.",
    failed: "Não foi possível enviar agora. Tente de novo daqui a pouco.",
    preview: "Na pré-visualização o envio fica desligado.",
  },
  en: {
    name: "Your name",
    email: "Email",
    phone: "Phone or WhatsApp",
    print: "Print you liked (optional)",
    printHint: "If you saw a print on the site, tell us which.",
    message: "The memory you want to keep",
    messageHint: "Tell us a little: the place, the person, the moment.",
    consent: "I allow Memoria Print to use these details to answer my request.",
    send: "Send request",
    sending: "Sending…",
    success: "We got your request. We will answer soon.",
    failed: "We could not send it right now. Please try again in a moment.",
    preview: "Sending is turned off in the preview.",
  },
  es: {
    name: "Tu nombre",
    email: "Email",
    phone: "Teléfono o WhatsApp",
    print: "Print que te interesó (opcional)",
    printHint: "Si viste un print en el sitio, dinos cuál.",
    message: "El recuerdo que quieres guardar",
    messageHint: "Cuéntanos un poco: el lugar, la persona, el momento.",
    consent: "Autorizo a Memoria Print a usar estos datos para responder a mi pedido.",
    send: "Enviar pedido",
    sending: "Enviando…",
    success: "Recibimos tu pedido. Te responderemos pronto.",
    failed: "No se pudo enviar ahora. Inténtalo de nuevo en un momento.",
    preview: "En la vista previa el envío está desactivado.",
  },
};

const fieldClass =
  "w-full rounded-xl border border-borda bg-areia-clara px-4 py-3 text-base text-tinta placeholder:text-tinta-suave/70 focus-visible:border-terracota focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracota/30 disabled:opacity-60";

/**
 * The custom print request form: what the visitor writes goes to Site › Pedidos de personalizado.
 * Checked here with the same rules the server applies; the hidden «website» field is for robots.
 * Inside the backoffice (the page preview) it draws the form but does not send.
 */
export function CustomRequestForm({ t }: { t: Localized }) {
  const { language } = useRender();
  const texts = FORM_TEXTS[language];
  const inPreview = typeof window !== "undefined" && window.location.pathname.startsWith("/admin");
  const [values, setValues] = useState({
    name: "",
    email: "",
    phone: "",
    print: "",
    message: "",
    website: "",
  });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const set = (key: keyof typeof values) => (value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inPreview || state === "sending") return;
    const parsed = submitCustomRequestSchema.safeParse({ ...values, language, consent });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0] ?? "form"), issue.message]),
        ),
      );
      return;
    }
    setErrors({});
    setState("sending");
    try {
      const result = await submitCustomRequest({ data: parsed.data });
      setState(result.ok ? "sent" : "failed");
    } catch {
      setState("failed");
    }
  }

  const input = (
    key: "name" | "email" | "phone" | "print",
    label: string,
    options: { type?: string; autoComplete?: string; hint?: string } = {},
  ) => (
    <div className="space-y-1.5">
      <label htmlFor={`request-${key}`} className="text-sm font-medium text-tinta">
        {label}
      </label>
      <input
        id={`request-${key}`}
        name={key}
        type={options.type ?? "text"}
        autoComplete={options.autoComplete}
        className={cn(fieldClass, errors[key] && "border-terracota")}
        value={values[key]}
        onChange={(event) => set(key)(event.target.value)}
        aria-invalid={errors[key] ? true : undefined}
        disabled={state === "sending"}
      />
      {errors[key] ? (
        <p role="alert" className="text-sm text-terracota-escura">
          {errors[key]}
        </p>
      ) : options.hint ? (
        <p className="text-xs text-tinta-suave">{options.hint}</p>
      ) : null}
    </div>
  );

  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-3 text-center">
          <Heading heading={str(t["heading"])} />
          {str(t["text"]) ? <p className="text-tinta-suave">{str(t["text"])}</p> : null}
        </div>
        {state === "sent" ? (
          <p
            role="status"
            className="flex items-center justify-center gap-2 rounded-2xl border border-cacto bg-areia-clara px-5 py-6 text-center text-tinta"
          >
            <CircleCheck className="size-5 shrink-0 text-cacto" aria-hidden />
            {str(t["success"]) || texts.success}
          </p>
        ) : (
          <form
            noValidate
            onSubmit={(event) => void submit(event)}
            className="space-y-4 rounded-2xl border border-borda bg-areia-clara p-5 sm:p-6"
          >
            {input("name", texts.name, { autoComplete: "name" })}
            <div className="grid gap-4 sm:grid-cols-2">
              {input("email", texts.email, { type: "email", autoComplete: "email" })}
              {input("phone", texts.phone, { type: "tel", autoComplete: "tel" })}
            </div>
            {errors["form"] ? (
              <p role="alert" className="text-sm text-terracota-escura">
                {errors["form"]}
              </p>
            ) : null}
            {input("print", texts.print, { hint: texts.printHint })}
            <div className="space-y-1.5">
              <label htmlFor="request-message" className="text-sm font-medium text-tinta">
                {texts.message}
              </label>
              <textarea
                id="request-message"
                name="message"
                rows={5}
                maxLength={2000}
                className={cn(fieldClass, errors["message"] && "border-terracota")}
                value={values.message}
                onChange={(event) => set("message")(event.target.value)}
                aria-invalid={errors["message"] ? true : undefined}
                disabled={state === "sending"}
              />
              {errors["message"] ? (
                <p role="alert" className="text-sm text-terracota-escura">
                  {errors["message"]}
                </p>
              ) : (
                <p className="text-xs text-tinta-suave">{texts.messageHint}</p>
              )}
            </div>
            {/* Robots fill every field; people never see this one. */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="absolute -left-[9999px] h-0 w-0 opacity-0"
              value={values.website}
              onChange={(event) => set("website")(event.target.value)}
            />
            <div className="space-y-1.5">
              <label className="flex items-start gap-3 text-sm text-tinta-suave">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  disabled={state === "sending"}
                  className="mt-1 size-4 accent-terracota"
                />
                {texts.consent}
              </label>
              {errors["consent"] ? (
                <p role="alert" className="text-sm text-terracota-escura">
                  {errors["consent"]}
                </p>
              ) : null}
            </div>
            {state === "failed" ? (
              <p role="alert" className="text-sm text-terracota-escura">
                {texts.failed}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={inPreview || state === "sending"}
                className="inline-flex items-center gap-2 rounded-full bg-terracota px-6 py-3 text-sm font-semibold text-areia transition-colors hover:bg-terracota-escura disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Send className="size-4" aria-hidden />
                {state === "sending" ? texts.sending : str(t["button"]) || texts.send}
              </button>
              {inPreview ? <p className="text-xs text-tinta-suave">{texts.preview}</p> : null}
            </div>
          </form>
        )}
      </FadeIn>
    </section>
  );
}
