import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { DoodleStar, DoodleWave } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import type { HomeTranslation } from "@/lib/shared/content/section-texts";

const PHOTO_DURATION_MS = 4500;

export function MarketsSection({
  t,
  pictures,
}: {
  t: HomeTranslation["markets"];
  /** Photos chosen in the CMS, by position; a position without one is left out. */
  pictures: (string | null)[];
}) {
  const photos = t.photosAlt.flatMap((alt, i) => {
    const src = pictures[i];
    return src ? [{ src, alt }] : [];
  });
  const slideCount = photos.length;
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const next = useCallback(
    () => setIndex((i) => (slideCount > 0 ? (i + 1) % slideCount : 0)),
    [slideCount],
  );
  const prev = useCallback(
    () => setIndex((i) => (slideCount > 0 ? (i - 1 + slideCount) % slideCount : 0)),
    [slideCount],
  );

  // Só avança enquanto a secção está visível.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      {
        threshold: 0.35,
      },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // As fotos avançam sozinhas.
  useEffect(() => {
    if (slideCount < 2 || !inView || hovered || reduceMotion) return;
    const timer = window.setTimeout(next, PHOTO_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [index, slideCount, inView, hovered, reduceMotion, next]);

  return (
    <section
      id="markets"
      aria-labelledby="markets-heading"
      className="scroll-mt-24 px-6 py-20 lg:py-28"
    >
      <div
        className={`mx-auto grid max-w-6xl items-center gap-14 border-t border-argila/25 pt-12 lg:gap-20 ${slideCount > 0 ? "lg:grid-cols-[1fr_1.05fr]" : ""}`}
      >
        <FadeIn>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-terracota">
            {t.eyebrow}
          </p>
          <h2
            id="markets-heading"
            className="mt-4 max-w-xl text-balance font-display text-4xl leading-[1.12] font-semibold tracking-tight text-tinta sm:text-5xl"
          >
            {t.heading}
          </h2>
          <p className="mt-6 max-w-lg text-base leading-relaxed text-tinta-suave sm:text-lg">
            {t.text}
          </p>
          <p className="mt-4 max-w-lg font-medium leading-relaxed text-terracota">{t.invitation}</p>
          <div className="mt-8 flex items-center gap-4">
            <DoodleWave aria-hidden="true" className="w-14 text-azul" />
            <p className="-rotate-2 font-hand text-2xl text-terracota sm:text-3xl">{t.caption}</p>
          </div>
        </FadeIn>

        {slideCount > 0 ? (
          <FadeIn delay={0.15} className="relative mx-auto w-full max-w-xl">
            <DoodleStar
              aria-hidden="true"
              className="pointer-events-none absolute -right-3 -top-5 z-10 w-9 rotate-12 text-amarelo sm:-right-4 sm:w-12"
            />
            <div
              ref={stageRef}
              role="group"
              aria-roledescription="carousel"
              aria-label={t.eyebrow}
              onMouseEnter={() => setHovered(true)}
              onMouseLeave={() => setHovered(false)}
              className="relative"
            >
              <div
                aria-hidden="true"
                className="absolute inset-0 translate-x-2 translate-y-2 rounded-[2rem] rounded-tr-[5rem] bg-amarelo lg:translate-x-3 lg:translate-y-3"
              />
              <div className="relative aspect-square overflow-hidden rounded-[2rem] rounded-tr-[5rem] bg-areia shadow-[0_18px_35px_-20px] shadow-argila/40">
                {photos.map(({ src, alt }, i) => {
                  return (
                    <div
                      key={`${i}-${src}`}
                      role="group"
                      aria-roledescription="slide"
                      aria-label={`${i + 1} / ${slideCount}`}
                      aria-hidden={index !== i}
                      className={`absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none ${index === i ? "opacity-100" : "pointer-events-none opacity-0"}`}
                    >
                      <img
                        src={src}
                        alt={alt}
                        width={720}
                        height={720}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mt-8 flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={prev}
                aria-label={t.prevLabel}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-argila/40 text-tinta transition-colors hover:border-terracota hover:text-terracota"
              >
                <ChevronLeft aria-hidden="true" className="h-5 w-5" />
              </button>
              <div className="flex flex-wrap items-center justify-center">
                {Array.from({ length: slideCount }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-label={`${t.goToLabel} ${i + 1}`}
                    aria-current={index === i}
                    className="group flex h-6 w-5 items-center justify-center"
                  >
                    <span
                      className={`block h-2 rounded-full transition-all ${index === i ? "w-6 bg-terracota" : "w-2 bg-argila/40 group-hover:bg-argila"}`}
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={next}
                aria-label={t.nextLabel}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-argila/40 text-tinta transition-colors hover:border-terracota hover:text-terracota"
              >
                <ChevronRight aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
          </FadeIn>
        ) : null}
      </div>
    </section>
  );
}
