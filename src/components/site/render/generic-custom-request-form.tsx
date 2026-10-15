import { CircleCheck, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { FadeIn } from "@/components/site/motion/fade-in";
import { submitCustomRequest } from "@/lib/site/public/public.functions";
import { submitCustomRequestSchema } from "@/lib/shared/content/schemas";
import type { Language } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import { useRender } from "./context";
import { siteButtonClass } from "@/components/site/layout/site-button";
import { Heading, type Localized, str } from "./generic-shared";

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
                className={siteButtonClass("md", "inline-flex items-center gap-2")}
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
