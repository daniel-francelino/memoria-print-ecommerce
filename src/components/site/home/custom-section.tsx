import { DoodleLeaf, DoodleStar, DoodleSun, DoodleVase } from "@/components/site/print/doodles";
import { AutoCarousel } from "@/components/site/motion/auto-carousel";
import { FadeIn } from "@/components/site/motion/fade-in";
import { MotionLink } from "@/components/site/motion/motion-link";
import { whatsappUrl } from "@/lib/shared/contact";
import type { CommonTranslation } from "@/lib/site/i18n/common";
import type { HomeTranslation } from "@/lib/site/i18n/home";
import { buttonLink, type ResolvedLinks } from "@/lib/shared/content/link";
import customPrintBlackCat from "@/assets/site/custom/13.webp";
import customPrintParisCouple from "@/assets/site/custom/jessica.webp";
import customPrintWhiteCat from "@/assets/site/custom/khaleensi.webp";
import customPrintFlowerPortrait from "@/assets/site/custom/marquise.webp";
import customPrintTuxedoCat from "@/assets/site/custom/ny.webp";
import customPrintCouplePopArt from "@/assets/site/custom/r_and_d.webp";

const stepIcons = [DoodleSun, DoodleVase, DoodleStar, DoodleLeaf];
const referenceAccents = [
  "text-azul",
  "text-cacto",
  "text-amarelo",
  "text-argila",
  "text-terracota",
];

export function CustomSection({
  t,
  tc,
  images,
  links,
}: {
  t: HomeTranslation["custom"];
  tc: CommonTranslation;
  /** Pictures chosen in the CMS, by position; the one in the code stays for any that is missing. */
  images?: (string | null)[];
  /** Where the button goes; without it, to WhatsApp with the message for a custom print. */
  links?: ResolvedLinks;
}) {
  const cta = buttonLink(links, "cta", { href: whatsappUrl(tc.whatsapp.custom), newTab: true });
  return (
    <section id="custom" className="scroll-mt-24 border-t border-borda/70 px-6 py-24 lg:py-32">
      <div className="mx-auto max-w-6xl">
        <div className="grid items-center gap-14 lg:grid-cols-[1.05fr_0.95fr]">
          <FadeIn className="max-w-2xl">
            <p className="font-hand text-2xl text-azul">{t.eyebrow}</p>
            <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
              {t.heading}
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-tinta-suave">{t.text}</p>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-sm font-medium text-tinta-suave">{t.referencesLabel}</span>
              {t.references.map((reference, i) => (
                <span
                  key={reference}
                  className={`font-hand rounded-full border border-borda bg-areia-clara px-3 py-1 text-base ${referenceAccents[i % referenceAccents.length]}`}
                >
                  {reference}
                </span>
              ))}
            </div>
          </FadeIn>
          <FadeIn delay={0.15} className="relative mx-auto w-full max-w-md">
            <DoodleStar className="pointer-events-none absolute -right-1 -top-6 z-10 w-9 text-amarelo" />
            <AutoCarousel
              className="aspect-4/5 w-full"
              images={[
                customPrintBlackCat,
                customPrintParisCouple,
                customPrintWhiteCat,
                customPrintFlowerPortrait,
                customPrintTuxedoCat,
                customPrintCouplePopArt,
              ].map((fallback, i) => ({ src: images?.[i] ?? fallback, alt: t.imagesAlt[i] ?? "" }))}
            />
          </FadeIn>
        </div>
        <div className="mt-20 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {stepIcons.map((Icon, i) => {
            const step = t.steps[i];
            if (!step) return null;
            return (
              <FadeIn key={step.title} delay={i * 0.1} className="relative">
                <p className="font-hand text-3xl text-terracota">{step.number}</p>
                <Icon className="mt-2 w-10 text-cacto" />
                <h3 className="mt-4 font-display text-xl font-semibold text-tinta">{step.title}</h3>
                <p className="mt-2 leading-relaxed text-tinta-suave">{step.text}</p>
              </FadeIn>
            );
          })}
        </div>
        <div className="mt-14 text-center">
          {cta ? (
            <MotionLink
              href={cta.href}
              {...(cta.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="inline-block rounded-full bg-terracota px-8 py-3.5 text-base font-semibold text-areia transition-colors hover:bg-terracota-escura"
            >
              {t.cta}
            </MotionLink>
          ) : null}
          <p className="mt-3 text-sm text-tinta-suave">{t.ctaNote}</p>
        </div>
      </div>
    </section>
  );
}
