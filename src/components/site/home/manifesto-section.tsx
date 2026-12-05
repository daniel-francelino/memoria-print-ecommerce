import { DoodleWave } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import type { HomeTranslation } from "@/lib/shared/content/section-texts";

export function ManifestoSection({ t }: { t: HomeTranslation["manifesto"] }) {
  return (
    <section className="bg-terracota px-6 py-20 text-areia">
      <FadeIn className="mx-auto max-w-4xl text-center">
        <DoodleWave className="mx-auto w-24 text-areia/70" />
        <p className="mt-8 font-display text-3xl leading-snug font-medium sm:text-4xl md:text-[2.75rem]">
          {t.line1}
          <br />
          {t.line2}
        </p>
        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-areia/85">{t.text}</p>
      </FadeIn>
    </section>
  );
}
