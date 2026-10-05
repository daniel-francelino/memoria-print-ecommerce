import { DoodleStar, DoodleWave } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import type { HomeTranslation } from "@/lib/i18n/home";
import fair1 from "@/assets/markets/market_1_1.webp";
import fair2 from "@/assets/markets/market_1_2.webp";
import fair3 from "@/assets/markets/market_1_3.webp";
import fair4 from "@/assets/markets/market_1_4.webp";
import fairVideo from "@/assets/markets/market_1_5.mp4";
import fairPoster from "@/assets/markets/market_1_5_poster.webp";

const portraits = [fair2, fair3, fair4];

export function FairsSection({ t }: { t: HomeTranslation["fairs"] }) {
  return (
    <section
      id="fairs"
      aria-labelledby="fairs-heading"
      className="scroll-mt-24 px-6 py-20 lg:py-28"
    >
      <div className="mx-auto max-w-6xl">
        <FadeIn className="grid gap-6 border-t border-argila/25 pt-8 lg:grid-cols-[1.1fr_1fr] lg:items-end lg:gap-20">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-terracota">
              {t.eyebrow}
            </p>
            <h2
              id="fairs-heading"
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
                  src={fairVideo}
                  poster={fairPoster}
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
            <div className="mt-6 grid grid-cols-3 gap-2 sm:mt-0 sm:gap-3 lg:gap-4">
              <img
                src={fair1}
                alt={t.photosAlt[0] ?? ""}
                width={1400}
                height={788}
                loading="lazy"
                className="col-span-3 aspect-video w-full rounded-2xl object-cover sm:rounded-3xl"
              />
              {portraits.map((src, i) => (
                <img
                  key={src}
                  src={src}
                  alt={t.photosAlt[i + 1] ?? ""}
                  width={720}
                  height={960}
                  loading="lazy"
                  className={`aspect-[3/4] w-full rounded-xl object-cover sm:rounded-2xl ${i === 1 ? "translate-y-3" : ""}`}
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
