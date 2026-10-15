import { DoodleCactus } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import type { HomeTranslation } from "@/lib/site/i18n/home";
import then from "@/assets/site/our_history/our_history_1.webp";
import now from "@/assets/site/our_history/our_history_2.webp";

export function StorySection({
  t,
  images,
}: {
  t: HomeTranslation["story"];
  /** Pictures chosen in the CMS; the one in the code stays for any that is missing. */
  images?: { then?: string | null; now?: string | null };
}) {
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
            <figure className="absolute left-0 top-0 z-10 w-[60%] -rotate-3">
              <img
                src={images?.then ?? then}
                alt=""
                width={608}
                height={608}
                loading="lazy"
                className="block w-full rounded-xl border-[5px] border-areia object-cover shadow-[0_25px_50px_-25px] shadow-argila/50"
              />
              <figcaption className="absolute -bottom-3 left-3 bg-azul px-3 py-1 font-hand text-xl font-bold text-areia shadow-md">
                {t.captionThen}
              </figcaption>
            </figure>
            <figure className="absolute bottom-4 right-0 z-20 w-[54%] rotate-3">
              <img
                src={images?.now ?? now}
                alt=""
                width={720}
                height={900}
                loading="lazy"
                className="block w-full rounded-xl border-[5px] border-areia object-cover shadow-[0_25px_50px_-25px] shadow-argila/50"
              />
              <figcaption className="absolute -bottom-3 right-3 bg-terracota px-3 py-1 font-hand text-xl font-bold text-areia shadow-md">
                {t.captionNow}
              </figcaption>
            </figure>
          </div>
        </FadeIn>
        <FadeIn delay={0.15} className="order-1 lg:order-2">
          <p className="font-hand text-2xl text-terracota">{t.eyebrow}</p>
          <h2 className="mt-3 font-display text-4xl leading-tight font-semibold tracking-tight text-tinta sm:text-[2.6rem]">
            {t.heading}
          </h2>
          {t.paragraphs.map((text, i) => (
            <p key={i} className={`${i === 0 ? "mt-6" : "mt-4"} leading-relaxed text-tinta-suave`}>
              {text}
            </p>
          ))}
        </FadeIn>
      </div>
    </section>
  );
}
