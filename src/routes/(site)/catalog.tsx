import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PublicPageView } from "@/components/site/render/public-page";
import { loadPublicPage, publicHeadOf } from "@/lib/site/public/public-load";
import { SiteFooter } from "@/components/site/layout/site-footer";
import { SiteHeader } from "@/components/site/layout/site-header";
import { CatalogFilters } from "@/components/site/catalog/catalog-filters";
import { VirtualizedPrintGrid } from "@/components/site/catalog/virtualized-print-grid";
import { DoodleWave } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import { MotionLink } from "@/components/site/motion/motion-link";
import { collections, fortalezaByTheSea } from "@/data/site/collections";
import { SITE_URL, whatsappUrl } from "@/lib/shared/contact";
import { catalogTranslations } from "@/lib/site/i18n/catalog";
import { commonTranslations } from "@/lib/site/i18n/common";
import { useLanguage } from "@/lib/shared/language";

const OG_IMAGE_URL = new URL(fortalezaByTheSea.cover, SITE_URL).href;

/** What the site shows while no release is published: the content that is in the code. */
const staticHead = () => ({
  meta: [
    { title: "Memoria Print: Catálogo de coleções" },
    {
      name: "description",
      content:
        "Todas as coleções autorais da Memoria Print, organizadas por lugar. Escolhe o teu print, ou pede uma versão personalizada.",
    },
    { property: "og:title", content: "Memoria Print: Catálogo de coleções" },
    {
      property: "og:description",
      content:
        "Todas as coleções autorais da Memoria Print, organizadas por lugar. Escolhe o teu print, ou pede uma versão personalizada.",
    },
    { property: "og:type", content: "website" },
    { property: "og:url", content: `${SITE_URL}/catalog` },
    { property: "og:image", content: OG_IMAGE_URL },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: OG_IMAGE_URL },
  ],
  links: [{ rel: "canonical", href: `${SITE_URL}/catalog` }],
});

export const Route = createFileRoute("/(site)/catalog")({
  loader: () => loadPublicPage("/catalog"),
  head: ({ loaderData }) =>
    loaderData?.status === "page" ? publicHeadOf(loaderData.head) : staticHead(),
  component: Catalog,
});

function Catalog() {
  const data = Route.useLoaderData();
  if (data.status === "page") return <PublicPageView page={data} />;
  return <StaticCatalog />;
}

function StaticCatalog() {
  const { language, setLanguage } = useLanguage();
  const tc = commonTranslations[language];
  const t = catalogTranslations[language];
  const [query, setQuery] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const normalizedQuery = query.trim().toLowerCase();
  const visibleCollections = collections
    .filter((collection) => selectedSlug === null || collection.slug === selectedSlug)
    .map((collection) => ({
      ...collection,
      prints: normalizedQuery
        ? collection.prints.filter(
            (print) =>
              print.title[language].toLowerCase().includes(normalizedQuery) ||
              print.text[language].toLowerCase().includes(normalizedQuery),
          )
        : collection.prints,
    }))
    .filter((collection) => collection.prints.length > 0);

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

          <CatalogFilters
            t={t}
            collections={collections}
            query={query}
            onQueryChange={setQuery}
            selectedSlug={selectedSlug}
            onSelectSlug={setSelectedSlug}
          />

          {visibleCollections.length === 0 && (
            <p className="mt-14 text-lg leading-relaxed text-tinta-suave">{t.noResults}</p>
          )}

          {visibleCollections.map((collection) => (
            <div
              key={collection.slug}
              id={collection.slug}
              className="mt-20 scroll-mt-24 first:mt-14"
            >
              <FadeIn className="max-w-2xl">
                <h2 className="font-display text-3xl font-semibold tracking-tight text-tinta sm:text-4xl">
                  {collection.name}
                </h2>
                <p className="mt-3 leading-relaxed text-tinta-suave">
                  {collection.description[language]}
                </p>
              </FadeIn>
              <div className="mt-10">
                <VirtualizedPrintGrid
                  prints={collection.prints}
                  language={language}
                  ctaLabel={tc.printCta}
                  ctaHrefFor={(print) => whatsappUrl(tc.whatsapp.perPrint(print.title[language]))}
                  enableLightbox
                  closeLabel={tc.close}
                />
              </div>
            </div>
          ))}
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
