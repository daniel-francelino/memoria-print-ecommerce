import { useMemo, useState } from "react";
import { CatalogFilters } from "@/components/site/catalog/catalog-filters";
import { VirtualizedPrintGrid } from "@/components/site/catalog/virtualized-print-grid";
import { DoodleWave } from "@/components/site/print/doodles";
import { BenefitsStrip, type BenefitItem } from "@/components/site/home/benefits-strip";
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
    case "benefits":
      return (
        <BenefitsStrip items={Array.isArray(t["items"]) ? (t["items"] as BenefitItem[]) : []} />
      );
    case "manifesto":
      return <ManifestoSection t={textsOf("manifesto", t)} />;
    case "paths":
      return <PathsSection t={textsOf("paths", t)} links={links} />;
    case "collections":
      return (
        <ProductRowBlock
          anchorId="collections"
          fallbackToAll
          texts={{
            eyebrow: String(t["eyebrow"] ?? ""),
            heading: String(t["heading"] ?? ""),
            text: String(t["text"] ?? ""),
            viewAll: String(t["viewAll"] ?? ""),
          }}
          productIds={Array.isArray(t["featured"]) ? (t["featured"] as string[]) : []}
          viewAllHref={links["viewAll"]?.href ?? null}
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
      return <CustomSection t={textsOf("custom", t)} images={imagesOf(t["images"], pictureOf)} />;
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
    case "catalogCustom":
      return null;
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
