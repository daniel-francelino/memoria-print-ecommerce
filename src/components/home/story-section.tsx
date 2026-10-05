import { DoodleCactus } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import type { HomeTranslation } from "@/lib/i18n/home";
import founder from "@/assets/markets/market_1_2.webp";
import visitor from "@/assets/markets/market_1_3.webp";

export function StorySection({ t }: { t: HomeTranslation["story"] }) {
  return (
    <section id="story" className="scroll-mt-24 px-6 py-24 lg:py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-2">
        <FadeIn className="relative order-2 lg:order-1">
          <DoodleCactus className="absolute -right-6 -top-8 z-30 w-12 rotate-6 text-cacto" />
          <div
            role="img"
            aria-label={t.imageAlt}
            className="relative mx-auto aspect-[5/6] w-full max-w-md"
          >
            <img
              src={founder}
              alt=""
              width={720}
              height={960}
              loading="lazy"
              className="absolute left-0 top-0 z-10 w-[58%] -rotate-3 rounded-xl border-[5px] border-areia object-cover shadow-[0_25px_50px_-25px] shadow-argila/50"
            />
            <img
              src={visitor}
              alt=""
              width={720}
              height={960}
              loading="lazy"
              className="absolute bottom-0 right-0 z-20 w-[58%] rotate-3 rounded-xl border-[5px] border-areia object-cover shadow-[0_25px_50px_-25px] shadow-argila/50"
            />
          </div>
          <p className="font-hand absolute -bottom-7 left-6 rotate-[-2deg] text-2xl text-azul">
            {t.caption}
          </p>
        </FadeIn>
        <FadeIn delay={0.15} className="order-1 lg:order-2">
          <p className="font-hand text-2xl text-terracota">{t.eyebrow}</p>
          <h2 className="mt-3 font-display text-4xl leading-tight font-semibold tracking-tight text-tinta sm:text-[2.6rem]">
            {t.heading}
          </h2>
          <p className="mt-6 leading-relaxed text-tinta-suave">{t.paragraph1}</p>
          <p className="mt-4 leading-relaxed text-tinta-suave">{t.paragraph2}</p>
          <p className="mt-4 leading-relaxed text-tinta-suave">{t.paragraph3}</p>
        </FadeIn>
      </div>
    </section>
  );
}
