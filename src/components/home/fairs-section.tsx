import { DoodleStar } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import type { HomeTranslation } from "@/lib/i18n/home";
import fair1 from "@/assets/markets/market_1_1.webp";
import fair2 from "@/assets/markets/market_1_2.webp";
import fair3 from "@/assets/markets/market_1_3.webp";
import fair4 from "@/assets/markets/market_1_4.webp";
import fairVideo from "@/assets/markets/market_1_5.mp4";
import fairPoster from "@/assets/markets/market_1_5_poster.webp";

const photos = [
  { src: fair1, w: 1400, h: 788, className: "col-span-3 aspect-video" },
  { src: fair2, w: 720, h: 960, className: "aspect-[3/4]" },
  { src: fair3, w: 720, h: 960, className: "aspect-[3/4]" },
  { src: fair4, w: 720, h: 960, className: "aspect-[3/4]" },
];

export function FairsSection({ t }: { t: HomeTranslation["fairs"] }) {
  return (
    <section id="fairs" className="scroll-mt-24 px-6 py-24 lg:py-32">
      <div className="mx-auto max-w-6xl">
        <FadeIn className="relative max-w-2xl">
          <DoodleStar className="absolute -left-8 -top-4 hidden w-7 text-amarelo lg:block" />
          <p className="font-hand text-2xl text-terracota">{t.eyebrow}</p>
          <h2 className="mt-3 font-display text-4xl leading-tight font-semibold tracking-tight text-tinta sm:text-[2.6rem]">
            {t.heading}
          </h2>
          <p className="mt-6 leading-relaxed text-tinta-suave">{t.text}</p>
        </FadeIn>
        <FadeIn delay={0.15} className="relative mt-14">
          <div className="grid gap-4 lg:grid-cols-[18rem_1fr] lg:items-stretch">
            <div className="mx-auto aspect-[9/16] w-full max-w-xs overflow-hidden rounded-[2rem] rounded-tl-[4rem] shadow-[0_30px_60px_-25px] shadow-argila/40 lg:mx-0 lg:aspect-auto lg:max-w-none">
              {/* Sem som: o vídeo corre sempre em mute e sem controlos de áudio. */}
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
            <div className="grid grid-cols-3 gap-4">
              {photos.map((p, i) => (
                <img
                  key={p.src}
                  src={p.src}
                  alt={t.photosAlt[i] ?? ""}
                  width={p.w}
                  height={p.h}
                  loading="lazy"
                  className={`w-full rounded-2xl object-cover shadow-[0_20px_40px_-25px] shadow-argila/40 ${p.className}`}
                />
              ))}
            </div>
          </div>
          <p className="font-hand mt-6 rotate-[-2deg] text-2xl text-azul lg:absolute lg:-bottom-9 lg:right-6 lg:mt-0">
            {t.caption}
          </p>
        </FadeIn>
      </div>
    </section>
  );
}
