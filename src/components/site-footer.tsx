import { Globe, Instagram, Mail } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import logoAsset from "@/assets/logo-memoria.png.asset.json";
import { EMAIL_ADDRESS, INSTAGRAM_URL, SITE_URL, whatsappUrl } from "@/lib/contact";
import type { CommonTranslation } from "@/lib/i18n/common";

export function SiteFooter({ t }: { t: CommonTranslation }) {
  return (
    <footer className="border-t border-borda px-6 py-14">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-8 text-center md:flex-row md:justify-between md:text-left">
        <div>
          <img src={logoAsset.url} alt="Memoria Print" className="mx-auto h-16 w-auto md:mx-0" />
          <p className="mt-3 text-sm text-tinta-suave">{t.footerTagline}</p>
        </div>
        <nav className="flex flex-wrap items-center justify-center gap-6 text-sm font-medium text-tinta-suave">
          <a href="/catalog" className="transition-colors hover:text-terracota">
            {t.nav.collections}
          </a>
          <a href="/#custom" className="transition-colors hover:text-terracota">
            {t.nav.custom}
          </a>
          <a href="/#values" className="transition-colors hover:text-terracota">
            {t.nav.brand}
          </a>
          <a href="/#story" className="transition-colors hover:text-terracota">
            {t.nav.story}
          </a>
        </nav>
        <div className="flex flex-col items-center gap-2 text-sm font-medium text-tinta-suave md:items-end">
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 transition-colors hover:text-terracota"
          >
            <Instagram className="h-4 w-4" aria-hidden="true" />
            @memoriaprint_
          </a>
          <a
            href={SITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 transition-colors hover:text-terracota"
          >
            <Globe className="h-4 w-4" aria-hidden="true" />
            memoriaprint.pt
          </a>
          <a
            href={whatsappUrl(t.whatsapp.generic)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 transition-colors hover:text-terracota"
          >
            <WhatsAppIcon className="h-4 w-4" />
            +351 926 855 686
          </a>
          <a
            href={`mailto:${EMAIL_ADDRESS}`}
            className="flex items-center gap-2 transition-colors hover:text-terracota"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            {EMAIL_ADDRESS}
          </a>
        </div>
      </div>
    </footer>
  );
}
