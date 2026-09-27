import logoMemoria from "@/assets/logo-memoria-transparent.png";
import { LanguageSwitcher } from "@/components/language-switcher";
import { MotionLink } from "@/components/motion/motion-link";
import type { CommonTranslation } from "@/lib/i18n/common";
import type { Language } from "@/lib/language";

export function SiteHeader({
  t,
  language,
  onLanguageChange,
}: {
  t: CommonTranslation;
  language: Language;
  onLanguageChange: (language: Language) => void;
}) {
  return (
    <header className="sticky top-0 z-50 border-b border-borda/70 bg-areia/90 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <a href="/" className="flex items-center">
          <img src={logoMemoria} alt="Memoria Print" className="h-14 w-auto" />
        </a>
        <div className="flex items-center gap-3 sm:gap-6">
          <nav className="hidden items-center gap-8 text-sm font-medium text-tinta-suave md:flex">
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
          <LanguageSwitcher language={language} onChange={onLanguageChange} />
          <MotionLink
            href="/#paths"
            className="rounded-full bg-terracota px-5 py-2.5 text-sm font-semibold text-areia transition-colors hover:bg-terracota-escura"
          >
            {t.headerCta}
          </MotionLink>
        </div>
      </div>
    </header>
  );
}
