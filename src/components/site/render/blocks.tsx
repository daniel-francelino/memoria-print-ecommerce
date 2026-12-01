import { useMemo, useState } from "react";
import { CatalogFilters } from "@/components/site/catalog/catalog-filters";
import { VirtualizedPrintGrid } from "@/components/site/catalog/virtualized-print-grid";
import { DoodleWave } from "@/components/site/print/doodles";
import { CollectionsSection } from "@/components/site/home/collections-section";
import { CustomSection } from "@/components/site/home/custom-section";
import { FinalCtaSection } from "@/components/site/home/final-cta-section";
import { HeroSection } from "@/components/site/home/hero-section";
import { ManifestoSection } from "@/components/site/home/manifesto-section";
import { MarketsSection } from "@/components/site/home/markets-section";
import { PathsSection } from "@/components/site/home/paths-section";
import { QuoteSection } from "@/components/site/home/quote-section";
import { StorySection } from "@/components/site/home/story-section";
import { ValuesSection } from "@/components/site/home/values-section";
import { FadeIn } from "@/components/site/motion/fade-in";
import { MotionLink } from "@/components/site/motion/motion-link";
import { productPath } from "@/lib/shared/content/store-paths";
import { CollectionGridBlock } from "@/components/site/shop/collection-grid-block";
import { ProductRowBlock } from "@/components/site/shop/product-row-block";
import { useShopOffer } from "@/components/site/shop/use-shop-offer";
import type { CatalogTranslation, HomeTranslation } from "@/lib/shared/content/section-texts";
import { localizeBlock, type BlockContent } from "@/lib/shared/content/blocks";
import { buttonLink } from "@/lib/shared/content/link";
import { showcaseCollections } from "@/lib/shared/content/showcase-render";
import type { RenderBlock } from "@/lib/shared/content/render-model";
import type { Accent } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import {
  CardsGrid,
  ContactBlock,
  CustomRequestForm,
  Divider,
  Faq,
  Fairs,
  Gallery,
  ImageText,
  Invite,
  RichTextSection,
  TextSection,
} from "./generic";
import { siteButtonClass } from "@/lib/site/button-class";
import { useCommonTexts, useRender, useResolvedLinks } from "@/hooks/site/render/use-render";

type T = Record<string, unknown>;

type SectionTexts = {
  [K in keyof HomeTranslation]: HomeTranslation[K];
} & { catalogHeader: CatalogTranslation };

function textsOf<K extends keyof SectionTexts>(_component: K, texts: T): SectionTexts[K] {
  return texts as unknown as SectionTexts[K];
}

const SHOP_PRINT_LABEL = "Ver na loja";

const BACKGROUND: Record<string, string> = {
  areia: "bg-areia",
  "areia-clara": "bg-areia-clara",
  "areia-escura": "bg-areia-escura",
};

const SPACING: Record<string, string> = {
  none: "",
  sm: "py-4",
  md: "py-8",
  lg: "py-16",
};

function CatalogBlock({ t }: { t: T }) {
  const { language, site } = useRender();
  const tc = useCommonTexts(t);
  const offer = useShopOffer();
  const fromShowcase = useMemo(() => showcaseCollections(site), [site]);
  const collections = useMemo(() => fromShowcase ?? [], [fromShowcase]);
  const [query, setQuery] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const texts = textsOf("catalogHeader", t);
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
    <section className="px-6 py-24 lg:py-32">
      <div className="mx-auto max-w-6xl">
        <FadeIn className="max-w-2xl">
          <p className="font-hand text-2xl text-terracota-escura">{texts.eyebrow}</p>
          <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
            {texts.heading}
          </h1>
          <p className="mt-5 text-lg leading-relaxed text-tinta-suave">{texts.text}</p>
        </FadeIn>

        <CatalogFilters
          t={texts}
          collections={collections}
          query={query}
          onQueryChange={setQuery}
          selectedSlug={selectedSlug}
          onSelectSlug={setSelectedSlug}
        />

        {visibleCollections.length === 0 && (
          <p className="mt-14 text-lg leading-relaxed text-tinta-suave">{texts.noResults}</p>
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
                ctaHrefFor={(print) =>
                  `https://wa.me/${site.contacts.whatsapp}?text=${encodeURIComponent(tc.whatsapp.perPrint(print.title[language]))}`
                }
                shopLinkFor={(print) =>
                  offer?.productIds.has(print.id)
                    ? {
                        href: `${productPath(language, print.id)}?country=${offer.country}`,
                        label: SHOP_PRINT_LABEL,
                      }
                    : null
                }
                enableLightbox
                closeLabel={tc.close}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function CatalogInvite({ t, links }: { t: T; links: ReturnType<typeof useResolvedLinks> }) {
  const cta = buttonLink(links, "cta");
  return (
    <section className="px-6 pb-24">
      <FadeIn className="paper-grain relative mx-auto max-w-4xl overflow-hidden rounded-[2.5rem] border border-borda bg-areia-clara px-8 py-16 text-center">
        <DoodleWave className="mx-auto w-20 text-azul" />
        <h2 className="mt-6 font-display text-3xl font-semibold tracking-tight text-tinta sm:text-4xl">
          {String(t["heading"] ?? "")}
        </h2>
        <p className="mx-auto mt-4 max-w-md leading-relaxed text-tinta-suave">
          {String(t["text"] ?? "")}
        </p>
        {cta?.href ? (
          <MotionLink
            href={cta.href}
            {...(cta.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className={siteButtonClass("lg", "mt-8 inline-block")}
          >
            {String(t["cta"] ?? "")}
          </MotionLink>
        ) : null}
      </FadeIn>
    </section>
  );
}

const imagesOf = (
  value: unknown,
  pictureOf: (image: { versionId: string } | null) => string | null,
) =>
  Array.isArray(value)
    ? value.map((image) => pictureOf((image as { versionId: string } | null) ?? null))
    : [];

function Component({ block }: { block: RenderBlock }) {
  const { language, site, pictureOf } = useRender();
  const showcase = useMemo(() => showcaseCollections(site), [site]);
  const content = block.content as BlockContent;
  const t = localizeBlock(block.component, content, language) as T;
  const links = useResolvedLinks(content);
  const tc = useCommonTexts(t);
  const accent = (block.appearance["accent"] as Accent | undefined) ?? "terracota";

  switch (block.component) {
    case "hero":
      return (
        <HeroSection
          t={textsOf("hero", t)}
          links={links}
          collage={{
            chosen: (Array.isArray(t["collage"]) ? (t["collage"] as { image: never }[]) : [])
              .map((item) => pictureOf(item.image))
              .filter((src): src is string => Boolean(src)),
            shuffleChosen: t["collageShuffle"] === true,
            pool: showcase?.flatMap((collection) => collection.prints.map((print) => print.image)),
          }}
        />
      );
    case "manifesto":
      return <ManifestoSection t={textsOf("manifesto", t)} />;
    case "paths":
      return <PathsSection t={textsOf("paths", t)} links={links} />;
    case "collections":
      return (
        <CollectionsSection
          t={textsOf("collections", t)}
          tc={tc}
          language={language}
          links={links}
          source={showcase ?? []}
          featured={Array.isArray(t["featured"]) ? (t["featured"] as string[]) : []}
          printHref={(print) =>
            `https://wa.me/${site.contacts.whatsapp}?text=${encodeURIComponent(tc.whatsapp.perPrint(print.title[language]))}`
          }
        />
      );
    case "productRow":
      return (
        <ProductRowBlock
          texts={{
            eyebrow: String(t["eyebrow"] ?? ""),
            heading: String(t["heading"] ?? ""),
            viewAll: String(t["viewAll"] ?? ""),
          }}
          productIds={Array.isArray(t["products"]) ? (t["products"] as string[]) : []}
          viewAllHref={links["viewAll"]?.href ?? null}
        />
      );
    case "collectionGrid":
      return (
        <CollectionGridBlock
          texts={{
            eyebrow: String(t["eyebrow"] ?? ""),
            heading: String(t["heading"] ?? ""),
            text: String(t["text"] ?? ""),
          }}
        />
      );
    case "custom":
      return (
        <CustomSection
          t={textsOf("custom", t)}
          links={links}
          images={imagesOf(t["images"], pictureOf)}
        />
      );
    case "markets":
      return (
        <MarketsSection t={textsOf("markets", t)} pictures={imagesOf(t["photos"], pictureOf)} />
      );
    case "values":
      return <ValuesSection t={textsOf("values", t)} />;
    case "story":
      return (
        <StorySection
          t={textsOf("story", t)}
          images={{
            then: pictureOf(t["imageThen"] as { versionId: string } | null),
            now: pictureOf(t["imageNow"] as { versionId: string } | null),
          }}
        />
      );
    case "quote":
      return <QuoteSection quote={String(t["quote"] ?? "")} />;
    case "finalCta":
      return <FinalCtaSection t={textsOf("finalCta", t)} links={links} />;
    case "catalogHeader":
      return <CatalogBlock t={t} />;
    case "catalogCustom":
      return <CatalogInvite t={t} links={links} />;
    case "textSection":
      return <TextSection t={t} />;
    case "richText":
      return <RichTextSection t={t} />;
    case "imageText":
      return <ImageText t={t} />;
    case "gallery":
      return <Gallery t={t} />;
    case "cardsGrid":
      return <CardsGrid t={t} accent={accent} />;
    case "invite":
      return <Invite t={t} accent={accent} />;
    case "contactBlock":
      return <ContactBlock t={t} />;
    case "customRequestForm":
      return <CustomRequestForm t={t} />;
    case "faq":
      return <Faq t={t} />;
    case "fairs":
      return <Fairs t={t} />;
    case "divider":
      return <Divider t={t} accent={accent} />;
    default:
      return null;
  }
}

export function BlockView({ block }: { block: RenderBlock }) {
  const background = BACKGROUND[String(block.appearance["background"] ?? "")] ?? "";
  const spacing = SPACING[String(block.appearance["spacing"] ?? "")] ?? "";
  return (
    <div
      {...(block.anchor ? { id: block.anchor } : {})}
      data-block={block.id}
      className={cn("scroll-mt-24", background, spacing)}
    >
      <Component block={block} />
    </div>
  );
}
