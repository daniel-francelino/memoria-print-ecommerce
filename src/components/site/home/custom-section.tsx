import { DoodleStar } from "@/components/site/print/doodles";
import { AutoCarousel } from "@/components/site/motion/auto-carousel";
import { FadeIn } from "@/components/site/motion/fade-in";
import type { HomeTranslation } from "@/lib/shared/content/section-texts";

const referenceAccents = [
  "text-azul",
  "text-cacto",
  "text-amarelo",
  "text-argila",
  "text-terracota",
];

export function CustomSection({
  t,
  images,
}: {
  t: HomeTranslation["custom"];
  images: (string | null)[];
}) {
  const slides = t.imagesAlt.flatMap((alt, i) => {
    const src = images[i];
    return src ? [{ src, alt }] : [];
  });
  return (
    <section id="custom" className="scroll-mt-24 border-t border-borda/70 px-6 py-24 lg:py-32">
      <div className="mx-auto max-w-6xl">
        <div className="grid items-center gap-14 lg:grid-cols-[0.95fr_1.05fr]">
          <FadeIn className="max-w-2xl lg:order-2">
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
          <FadeIn delay={0.15} className="relative mx-auto w-full max-w-md lg:order-1">
            <DoodleStar className="pointer-events-none absolute -right-1 -top-6 z-10 w-9 text-amarelo" />
            {slides.length > 0 ? (
              <AutoCarousel className="aspect-4/5 w-full" images={slides} />
            ) : null}
          </FadeIn>
        </div>
      </div>
    </section>
  );
}
