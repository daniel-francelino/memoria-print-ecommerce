import { createFileRoute } from "@tanstack/react-router";
import { PublicPageView } from "@/components/site-render/public-page";
import { loadPublicPage, publicHeadOf } from "@/lib/site/public-load";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { HeroSection } from "@/components/home/hero-section";
import { ManifestoSection } from "@/components/home/manifesto-section";
import { PathsSection } from "@/components/home/paths-section";
import { CollectionsSection } from "@/components/home/collections-section";
import { CustomSection } from "@/components/home/custom-section";
import { MarketsSection } from "@/components/home/markets-section";
import { ValuesSection } from "@/components/home/values-section";
import { StorySection } from "@/components/home/story-section";
import { QuoteSection } from "@/components/home/quote-section";
import { FinalCtaSection } from "@/components/home/final-cta-section";
import { SITE_URL } from "@/lib/contact";
import { commonTranslations } from "@/lib/i18n/common";
import { homeTranslations } from "@/lib/i18n/home";
import { useLanguage } from "@/lib/language";
import heroSala from "@/assets/hero-sala.png";

const OG_IMAGE_URL = new URL(heroSala, SITE_URL).href;

/** What the site shows while no release is published: the content that is in the code. */
const staticHead = () => ({
  meta: [
    { title: "Memoria Print: Há memórias à espera de uma parede" },
    {
      name: "description",
      content:
        "Prints autorais e personalizados nascidos de memórias: a luz do litoral nordestino, o deserto, o artesanal. Não é sobre preencher espaço. É sobre guardar tempo.",
    },
    { property: "og:title", content: "Memoria Print: Há memórias à espera de uma parede" },
    {
      property: "og:description",
      content:
        "Prints autorais e personalizados nascidos de memórias: a luz do litoral nordestino, o deserto, o artesanal. Não é sobre preencher espaço. É sobre guardar tempo.",
    },
    { property: "og:type", content: "website" },
    { property: "og:url", content: SITE_URL },
    { property: "og:image", content: OG_IMAGE_URL },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: OG_IMAGE_URL },
  ],
  links: [{ rel: "canonical", href: SITE_URL }],
});

export const Route = createFileRoute("/")({
  loader: () => loadPublicPage("/"),
  head: ({ loaderData }) =>
    loaderData?.status === "page" ? publicHeadOf(loaderData.head) : staticHead(),
  component: Index,
});

function Index() {
  const data = Route.useLoaderData();
  // Published: the page made in the CMS. Otherwise the content of the code.
  if (data.status === "page") return <PublicPageView page={data} />;
  return <StaticHome />;
}

function StaticHome() {
  const { language, setLanguage } = useLanguage();
  const tc = commonTranslations[language];
  const t = homeTranslations[language];

  return (
    <div className="min-h-screen bg-areia text-tinta">
      <SiteHeader t={tc} language={language} onLanguageChange={setLanguage} />
      <HeroSection t={t.hero} />
      <ManifestoSection t={t.manifesto} />
      <PathsSection t={t.paths} />
      <CollectionsSection t={t.collections} tc={tc} language={language} />
      <CustomSection t={t.custom} tc={tc} />
      <MarketsSection t={t.markets} />
      <ValuesSection t={t.values} />
      <StorySection t={t.story} />
      <QuoteSection quote={t.quote} />
      <FinalCtaSection t={t.finalCta} tc={tc} />
      <SiteFooter t={tc} />
    </div>
  );
}
