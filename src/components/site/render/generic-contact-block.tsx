import { Instagram, Mail } from "lucide-react";
import { WhatsAppIcon } from "@/components/shared/icons/whatsapp-icon";
import { FadeIn } from "@/components/site/motion/fade-in";
import { Heading, type Localized } from "./generic-shared";
import { str } from "@/lib/site/render/values";
import { useRender } from "@/hooks/site/render/use-render";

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
