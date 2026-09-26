import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { DoodleWave } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import { MotionLink } from "@/components/motion/motion-link";
import { PrintCard } from "@/components/print-card";
import { prints } from "@/data/prints";
import { SITE_URL, whatsappUrl } from "@/lib/contact";
import { catalogTranslations } from "@/lib/i18n/catalog";
import { commonTranslations } from "@/lib/i18n/common";
import { useLanguage } from "@/lib/language";
import printLitoral from "@/assets/print-litoral.jpg";

const OG_IMAGE_URL = new URL(printLitoral, SITE_URL).href;

export const Route = createFileRoute("/catalog")({
  head: () => ({
    meta: [
      { title: "Catálogo de prints — Memoria Print" },
      {
        name: "description",
        content:
          "Todos os prints autorais da Memoria Print: o litoral, o deserto e a caatinga, o artesanal. Escolhe o teu, ou pede uma versão personalizada.",
      },
      { property: "og:title", content: "Catálogo de prints — Memoria Print" },
      {
        property: "og:description",
        content:
          "Todos os prints autorais da Memoria Print: o litoral, o deserto e a caatinga, o artesanal. Escolhe o teu, ou pede uma versão personalizada.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE_URL}/catalog` },
      { property: "og:image", content: OG_IMAGE_URL },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: OG_IMAGE_URL },
    ],
    links: [{ rel: "canonical", href: `${SITE_URL}/catalog` }],
  }),
  component: Catalog,
});

function Catalog() {
  const { language, setLanguage } = useLanguage();
  const tc = commonTranslations[language];
  const t = catalogTranslations[language];

  return (
    <div className="min-h-screen bg-areia text-tinta">
      <SiteHeader t={tc} language={language} onLanguageChange={setLanguage} />

      <section className="px-6 py-24 lg:py-32">
        <div className="mx-auto max-w-6xl">
          <FadeIn className="max-w-2xl">
            <p className="font-hand text-2xl text-terracota">{t.eyebrow}</p>
            <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
              {t.heading}
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-tinta-suave">{t.text}</p>
          </FadeIn>
          <div className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-3">
            {prints.map((print, i) => (
              <PrintCard
                key={print.id}
                print={print}
                language={language}
                rotateClass={i % 2 === 0 ? "sm:-rotate-1" : "sm:rotate-1"}
                delay={i * 0.1}
                ctaLabel={tc.printCta}
                ctaHref={whatsappUrl(tc.whatsapp.perPrint(print.translations[language].title))}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Custom print invitation */}
      <section className="px-6 pb-24">
        <FadeIn className="paper-grain relative mx-auto max-w-4xl overflow-hidden rounded-[2.5rem] border border-borda bg-areia-clara px-8 py-16 text-center">
          <DoodleWave className="mx-auto w-20 text-azul" />
          <h2 className="mt-6 font-display text-3xl font-semibold tracking-tight text-tinta sm:text-4xl">
            {t.custom.heading}
          </h2>
          <p className="mx-auto mt-4 max-w-md leading-relaxed text-tinta-suave">{t.custom.text}</p>
          <MotionLink
            href={whatsappUrl(tc.whatsapp.custom)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-8 inline-block rounded-full bg-terracota px-8 py-3.5 text-base font-semibold text-areia transition-colors hover:bg-terracota-escura"
          >
            {t.custom.cta}
          </MotionLink>
        </FadeIn>
      </section>

      <SiteFooter t={tc} />
    </div>
  );
}
