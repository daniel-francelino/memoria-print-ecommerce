import { DoodleDots, DoodleStar, DoodleWave } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import { MotionLink } from "@/components/motion/motion-link";
import type { HomeTranslation } from "@/lib/i18n/home";
import heroSala from "@/assets/hero-sala.jpg";

export function HeroSection({ t }: { t: HomeTranslation["hero"] }) {
  return (
    <section className="relative overflow-hidden">
      <DoodleDots className="pointer-events-none absolute left-[6%] top-24 hidden w-14 text-terracota/60 lg:block" />
      <DoodleStar className="pointer-events-none absolute right-[8%] top-16 hidden w-8 text-amarelo lg:block" />
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 pb-24 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pb-32 lg:pt-24">
        <FadeIn>
          <p className="font-hand text-2xl text-terracota">{t.eyebrow}</p>
          <h1 className="mt-4 font-display text-5xl leading-[1.08] font-semibold tracking-tight text-tinta sm:text-6xl">
            {t.titleTop}
            <br />
            {t.titleBottomPre}{" "}
            <em className="text-terracota not-italic underline decoration-amarelo decoration-wavy decoration-2 underline-offset-8">
              {t.titleHighlight}
            </em>
            .
          </h1>
          <p className="mt-7 max-w-md text-lg leading-relaxed text-tinta-suave">{t.subtitle}</p>
          <p className="mt-1 font-display text-xl italic text-tinta">{t.subtitle2}</p>
          <div className="mt-10 flex flex-wrap items-center gap-5">
            <MotionLink
              href="#paths"
              className="rounded-full bg-terracota px-8 py-3.5 text-base font-semibold text-areia transition-colors hover:bg-terracota-escura"
            >
              {t.ctaPrimary}
            </MotionLink>
            <a
              href="#story"
              className="text-base font-medium text-tinta underline decoration-argila decoration-2 underline-offset-4 transition-colors hover:text-terracota"
            >
              {t.ctaSecondary}
            </a>
          </div>
        </FadeIn>
        <FadeIn delay={0.15} className="relative">
          <DoodleWave className="absolute -left-8 -top-6 w-20 rotate-[-8deg] text-azul" />
          <div className="overflow-hidden rounded-[2.5rem] rounded-tr-[6rem] shadow-[0_30px_60px_-25px] shadow-argila/40">
            <img
              src={heroSala}
              alt={t.imageAlt}
              width={1600}
              height={912}
              className="h-full w-full object-cover"
            />
          </div>
          <p className="font-hand absolute -bottom-7 right-6 rotate-[-2deg] text-2xl text-terracota">
            {t.caption}
          </p>
        </FadeIn>
      </div>
    </section>
  );
}
