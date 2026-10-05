import { DoodleStar, DoodleWave } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import type { HomeTranslation } from "@/lib/i18n/home";
import market8 from "@/assets/markets/market_1_8.webp";
import market6 from "@/assets/markets/market_1_6.webp";
import market7 from "@/assets/markets/market_1_7.webp";
import market10 from "@/assets/markets/market_1_10.webp";
import marketVideo from "@/assets/markets/market_1_5.mp4";
import marketPoster from "@/assets/markets/market_1_5_poster.webp";

const photos = [market8, market6, market7, market10];

export function MarketsSection({ t }: { t: HomeTranslation["markets"] }) {
  return (
    <section
      id="markets"
      aria-labelledby="markets-heading"
      className="scroll-mt-24 px-6 py-20 lg:py-28"
    >
      <div className="mx-auto max-w-6xl">
        <FadeIn className="grid gap-6 border-t border-argila/25 pt-8 lg:grid-cols-[1.1fr_1fr] lg:items-end lg:gap-20">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-terracota">
              {t.eyebrow}
            </p>
            <h2
              id="markets-heading"
              className="mt-4 max-w-xl text-balance font-display text-4xl leading-[1.12] font-semibold tracking-tight text-tinta sm:text-5xl"
            >
              {t.heading}
            </h2>
          </div>
          <div className="max-w-lg">
            <p className="text-base leading-relaxed text-tinta-suave sm:text-lg">{t.text}</p>
            <p className="mt-4 font-medium leading-relaxed text-terracota">{t.invitation}</p>
          </div>
        </FadeIn>

        <FadeIn delay={0.15} className="relative mt-10 sm:mt-12">
          <DoodleStar
            aria-hidden="true"
            className="pointer-events-none absolute -right-3 -top-5 z-10 w-9 rotate-12 text-amarelo sm:-right-4 sm:w-12"
          />
          <div className="grid items-start gap-4 sm:grid-cols-[0.8fr_1.6fr] sm:gap-5 lg:gap-7">
            <div className="relative mx-auto w-full max-w-[17rem] sm:max-w-none">
              <div
                aria-hidden="true"
                className="absolute inset-0 translate-x-2 translate-y-2 rounded-t-[5rem] rounded-b-2xl bg-amarelo lg:translate-x-3 lg:translate-y-3"
              />
              <div className="relative aspect-[9/16] overflow-hidden rounded-t-[5rem] rounded-b-2xl bg-areia shadow-[0_18px_35px_-20px] shadow-argila/40">
                {/* Sem som: o ficheiro não tem faixa de áudio e corre em mute, sem controlos. */}
                <video
                  src={marketVideo}
                  poster={marketPoster}
                  aria-label={t.videoLabel}
                  autoPlay
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-2 sm:mt-0 sm:gap-3 lg:gap-4">
              {photos.map((src, i) => (
                <img
                  key={src}
                  src={src}
                  alt={t.photosAlt[i] ?? ""}
                  width={720}
                  height={720}
                  loading="lazy"
                  className={`aspect-square w-full rounded-xl object-cover sm:rounded-2xl ${i % 2 === 1 ? "translate-y-6" : ""}`}
                />
              ))}
            </div>
          </div>
          <div className="mt-8 flex items-center justify-end gap-4 pr-2 sm:mt-6">
            <DoodleWave aria-hidden="true" className="w-14 text-azul" />
            <p className="-rotate-2 font-hand text-2xl text-terracota sm:text-3xl">{t.caption}</p>
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
