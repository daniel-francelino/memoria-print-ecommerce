import { DoodleCactus } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import type { HomeTranslation } from "@/lib/i18n/home";
import prateleira from "@/assets/prateleira.jpg";

export function StorySection({ t }: { t: HomeTranslation["story"] }) {
  return (
    <section id="story" className="scroll-mt-24 px-6 py-24 lg:py-32">
      <div className="mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-2">
        <FadeIn className="relative order-2 lg:order-1">
          <DoodleCactus className="absolute -right-6 -top-8 w-12 rotate-6 text-cacto" />
          <div className="overflow-hidden rounded-[2.5rem] rounded-bl-[6rem] shadow-[0_30px_60px_-25px] shadow-argila/40">
            <img
              src={prateleira}
              alt={t.imageAlt}
              width={1200}
              height={912}
              loading="lazy"
              className="h-full w-full object-cover"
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
