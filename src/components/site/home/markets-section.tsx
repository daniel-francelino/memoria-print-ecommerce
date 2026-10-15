import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { DoodleStar, DoodleWave } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import type { HomeTranslation } from "@/lib/site/i18n/home";
import market1 from "@/assets/site/markets/market_1_1.webp";
import market2 from "@/assets/site/markets/market_1_2.webp";
import market3 from "@/assets/site/markets/market_1_3.webp";
import market4 from "@/assets/site/markets/market_1_4.webp";
import market6 from "@/assets/site/markets/market_1_6.webp";
import market7 from "@/assets/site/markets/market_1_7.webp";
import market8 from "@/assets/site/markets/market_1_8.webp";
import market9 from "@/assets/site/markets/market_1_9.webp";
import market10 from "@/assets/site/markets/market_1_10.webp";
import marketVideo from "@/assets/site/markets/market_1_5.mp4";
import marketPoster from "@/assets/site/markets/market_1_5_poster.webp";

// Ordem das fotos = ordem dos textos alternativos em `photosAlt`.
const photos = [market1, market9, market8, market3, market6, market10, market2, market4, market7];
// O slide 0 é o vídeo; as fotos seguem-no.
const slideCount = photos.length + 1;
const PHOTO_DURATION_MS = 4500;

export function MarketsSection({
  t,
  pictures,
}: {
  t: HomeTranslation["markets"];
  /** Photos chosen in the CMS, by position; the one in the code stays for any that is missing. */
  pictures?: (string | null)[];
}) {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const next = useCallback(() => setIndex((i) => (i + 1) % slideCount), []);
  const prev = useCallback(() => setIndex((i) => (i - 1 + slideCount) % slideCount), []);

  // Só avança (e só toca o vídeo) enquanto a secção está visível.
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

  // O vídeo recomeça sempre do início quando volta a ser o slide ativo.
  useEffect(() => {
    if (index === 0 && videoRef.current) videoRef.current.currentTime = 0;
  }, [index]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (index === 0 && inView && !reduceMotion) {
      // Se o browser bloquear a reprodução, salta para as fotos em vez de ficar parado.
      video.play().catch(next);
    } else {
      video.pause();
    }
  }, [index, inView, reduceMotion, next]);

  // As fotos avançam sozinhas; o vídeo avança quando termina (onEnded).
  useEffect(() => {
    if (index === 0 || !inView || hovered || reduceMotion) return;
    const timer = window.setTimeout(next, PHOTO_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [index, inView, hovered, reduceMotion, next]);

  return (
    <section
      id="markets"
      aria-labelledby="markets-heading"
      className="scroll-mt-24 px-6 py-20 lg:py-28"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-14 border-t border-argila/25 pt-12 lg:grid-cols-[1fr_1.05fr] lg:gap-20">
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
              <div
                role="group"
                aria-roledescription="slide"
                aria-label={`1 / ${slideCount}`}
                aria-hidden={index !== 0}
                className={`absolute inset-0 flex justify-center bg-amarelo transition-opacity duration-700 motion-reduce:transition-none ${index === 0 ? "opacity-100" : "pointer-events-none opacity-0"}`}
              >
                {/* Sem som: o ficheiro não tem faixa de áudio e corre em mute. */}
                <video
                  ref={videoRef}
                  src={marketVideo}
                  poster={marketPoster}
                  aria-label={t.videoLabel}
                  muted
                  playsInline
                  controls={Boolean(reduceMotion)}
                  preload="metadata"
                  onEnded={next}
                  onError={() => index === 0 && next()}
                  className="h-full w-auto object-cover"
                />
              </div>
              {photos.map((fallback, i) => {
                const src = pictures?.[i] ?? fallback;
                return (
                  <div
                    key={`${i}-${src}`}
                    role="group"
                    aria-roledescription="slide"
                    aria-label={`${i + 2} / ${slideCount}`}
                    aria-hidden={index !== i + 1}
                    className={`absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none ${index === i + 1 ? "opacity-100" : "pointer-events-none opacity-0"}`}
                  >
                    <img
                      src={src}
                      alt={t.photosAlt[i] ?? ""}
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
      </div>
    </section>
  );
}
