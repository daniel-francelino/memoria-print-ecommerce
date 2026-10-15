import { useEffect, useMemo, useState } from "react";
import { FadeIn } from "@/components/site/motion/fade-in";
import { PrintCard } from "@/components/site/print/print-card";
import { collections } from "@/data/site/collections";
import { whatsappUrl } from "@/lib/shared/contact";
import type { CommonTranslation } from "@/lib/site/i18n/common";
import type { CollectionPrint } from "@/lib/shared/content/collections-types";
import type { HomeTranslation } from "@/lib/site/i18n/home";
import { buttonLink, type ResolvedLinks } from "@/lib/shared/content/link";
import type { Language } from "@/lib/shared/language";
import type { Collection } from "@/lib/shared/content/collections-types";

const TEASER_COUNT = 8;
const allPrints = collections.flatMap((collection) => collection.prints);

function shuffled(prints: CollectionPrint[]): CollectionPrint[] {
  const result = prints.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = result[i];
    const b = result[j];
    if (a === undefined || b === undefined) continue;
    result[i] = b;
    result[j] = a;
  }
  return result;
}

export function CollectionsSection({
  t,
  tc,
  language,
  links,
  source,
  featured,
  printHref,
}: {
  t: HomeTranslation["collections"];
  tc: CommonTranslation;
  language: Language;
  /** Where «ver tudo» goes; without it, to the catalogue. */
  links?: ResolvedLinks;
  /** The collections to draw prints from (the showcase); the ones in the code when omitted. */
  source?: Collection[];
  /** Products picked in the CMS (ids), shown in this order; without any, prints drawn at random. */
  featured?: string[];
  /** Where a print's button goes; WhatsApp with the print's message when omitted. */
  printHref?: (print: CollectionPrint) => string;
}) {
  const prints = useMemo(
    () => (source ? source.flatMap((collection) => collection.prints) : allPrints),
    [source],
  );
  const chosen = useMemo(
    () =>
      source && featured && featured.length > 0
        ? featured.flatMap((id) => prints.find((print) => print.id === id) ?? [])
        : [],
    [source, featured, prints],
  );
  const viewAll = buttonLink(links, "viewAll", { href: "/catalog", newTab: false });
  // Starts with a fixed slice so server and first client render match, then
  // swaps to a random pick once mounted so every visit sees a different mix.
  const [teaserPrints, setTeaserPrints] = useState(() =>
    chosen.length > 0 ? chosen : prints.slice(0, TEASER_COUNT),
  );

  useEffect(() => {
    setTeaserPrints(chosen.length > 0 ? chosen : shuffled(prints).slice(0, TEASER_COUNT));
  }, [prints, chosen]);

  return (
    <section id="collections" className="scroll-mt-24 px-6 py-24 lg:py-32">
      <div className="mx-auto max-w-6xl">
        <FadeIn className="max-w-2xl">
          <p className="font-hand text-2xl text-terracota">{t.eyebrow}</p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
            {t.heading}
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-tinta-suave">{t.text}</p>
        </FadeIn>
        <div className="mt-14 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4 lg:gap-8">
          {teaserPrints.map((print, i) => (
            <PrintCard
              key={print.id}
              print={print}
              language={language}
              rotateClass={i % 2 === 0 ? "sm:-rotate-1" : "sm:rotate-1"}
              delay={i * 0.1}
              ctaLabel={tc.printCta}
              ctaHref={
                printHref
                  ? printHref(print)
                  : whatsappUrl(tc.whatsapp.perPrint(print.title[language]))
              }
            />
          ))}
        </div>
        {viewAll ? (
          <div className="mt-14 text-center">
            <a
              href={viewAll.href}
              {...(viewAll.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="text-sm font-semibold text-terracota underline decoration-amarelo decoration-2 underline-offset-4 transition-colors hover:text-terracota-escura"
            >
              {t.viewAll}
            </a>
          </div>
        ) : null}
      </div>
    </section>
  );
}
