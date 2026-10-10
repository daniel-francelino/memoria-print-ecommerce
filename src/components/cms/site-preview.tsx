import { useState } from "react";

import { CatalogFilters } from "@/components/catalog/catalog-filters";
import { VirtualizedPrintGrid } from "@/components/catalog/virtualized-print-grid";
import { DoodleWave } from "@/components/doodles";
import { CollectionsSection } from "@/components/home/collections-section";
import { CustomSection } from "@/components/home/custom-section";
import { FinalCtaSection } from "@/components/home/final-cta-section";
import { HeroSection } from "@/components/home/hero-section";
import { ManifestoSection } from "@/components/home/manifesto-section";
import { MarketsSection } from "@/components/home/markets-section";
import { PathsSection } from "@/components/home/paths-section";
import { QuoteSection } from "@/components/home/quote-section";
import { StorySection } from "@/components/home/story-section";
import { ValuesSection } from "@/components/home/values-section";
import { FadeIn } from "@/components/motion/fade-in";
import { MotionLink } from "@/components/motion/motion-link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { collections } from "@/data/collections";
import { whatsappUrl } from "@/lib/contact";
import type { CatalogTranslation } from "@/lib/i18n/catalog";
import type { CommonTranslation } from "@/lib/i18n/common";
import type { HomeTranslation } from "@/lib/i18n/home";
import { localizeBlock } from "@/lib/site/blocks";
import {
  commonFromSettings,
  type PreviewBlock,
  type PreviewExtra,
  type PreviewSettings,
} from "@/lib/site/common";
import type { Language } from "@/lib/site/types";

import { GenericBlock, GenericPageTitle } from "./generic-blocks";

/**
 * The page as the site would show it with these texts, rendered by the site's own components
 * (they receive their texts as props, so nothing in them changes). Pictures, prints and links
 * still come from the code: they move to the CMS in later phases.
 */
export function SitePreview({
  page,
  blocks,
  settings,
  extra,
  language,
  onLanguageChange,
}: {
  /** home, catalog, or the key of a new page. */
  page: string;
  blocks: PreviewBlock[];
  settings: PreviewSettings;
  /** For new pages: their title, the pictures of their images and the upcoming fairs. */
  extra: PreviewExtra;
  language: Language;
  onLanguageChange: (language: Language) => void;
}) {
  const tc = commonFromSettings(settings, language);
  return (
    <div className="min-h-screen bg-areia text-tinta">
      <SiteHeader t={tc} language={language} onLanguageChange={onLanguageChange} />
      {page !== "home" && page !== "catalog" ? (
        <>
          <GenericPageTitle title={extra.title?.[language] || extra.title?.pt || ""} />
          {blocks
            .filter((block) => block.visible)
            .map((block, index) => (
              <GenericBlock
                key={`${block.type}-${index}`}
                type={block.type}
                content={block.content}
                language={language}
                tc={tc}
                pictureOf={(image) => (image ? (extra.pictures[image.versionId] ?? null) : null)}
                fairs={extra.fairs}
              />
            ))}
        </>
      ) : page === "home" ? (
        blocks
          .filter((block) => block.visible)
          .map((block) => <HomeBlock key={block.type} block={block} tc={tc} language={language} />)
      ) : (
        <CatalogPreview blocks={blocks} tc={tc} language={language} />
      )}
      <SiteFooter t={tc} />
    </div>
  );
}

function HomeBlock({
  block,
  tc,
  language,
}: {
  block: PreviewBlock;
  tc: CommonTranslation;
  language: Language;
}) {
  const t = localizeBlock(block.type, block.content, language) as Record<string, unknown>;
  switch (block.type) {
    case "hero":
      return <HeroSection t={t as HomeTranslation["hero"]} />;
    case "manifesto":
      return <ManifestoSection t={t as HomeTranslation["manifesto"]} />;
    case "paths":
      return <PathsSection t={t as HomeTranslation["paths"]} />;
    case "collections":
      return (
        <CollectionsSection t={t as HomeTranslation["collections"]} tc={tc} language={language} />
      );
    case "custom":
      return <CustomSection t={t as HomeTranslation["custom"]} tc={tc} />;
    case "markets":
      return <MarketsSection t={t as HomeTranslation["markets"]} />;
    case "values":
      return <ValuesSection t={t as HomeTranslation["values"]} />;
    case "story":
      return <StorySection t={t as HomeTranslation["story"]} />;
    case "quote":
      return <QuoteSection quote={String(t["quote"] ?? "")} />;
    case "finalCta":
      return <FinalCtaSection t={t as HomeTranslation["finalCta"]} tc={tc} />;
    default:
      return null;
  }
}

/**
 * Mirror of src/routes/catalog.tsx (same components and markup), fed by the CMS. The route keeps its
 * markup inline, so it cannot be reused without changing it; when the site reads the CMS, the
 * route itself will take these texts and this mirror goes away.
 */
function CatalogPreview({
  blocks,
  tc,
  language,
}: {
  blocks: PreviewBlock[];
  tc: CommonTranslation;
  language: Language;
}) {
  const [query, setQuery] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const header = blocks.find((block) => block.type === "catalogHeader");
  const invite = blocks.find((block) => block.type === "catalogCustom");
  const t = {
    ...(header ? localizeBlock(header.type, header.content, language) : {}),
    custom: invite ? localizeBlock(invite.type, invite.content, language) : {},
  } as CatalogTranslation;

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
    <>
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
            <div key={collection.slug} className="mt-20 first:mt-14">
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

      {invite?.visible ? (
        <section className="px-6 pb-24">
          <FadeIn className="paper-grain relative mx-auto max-w-4xl overflow-hidden rounded-[2.5rem] border border-borda bg-areia-clara px-8 py-16 text-center">
            <DoodleWave className="mx-auto w-20 text-azul" />
            <h2 className="mt-6 font-display text-3xl font-semibold tracking-tight text-tinta sm:text-4xl">
              {t.custom.heading}
            </h2>
            <p className="mx-auto mt-4 max-w-md leading-relaxed text-tinta-suave">
              {t.custom.text}
            </p>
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
      ) : null}
    </>
  );
}
