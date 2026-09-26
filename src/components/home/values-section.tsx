import { DoodleLeaf, DoodleSun, DoodleWave } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import type { HomeTranslation } from "@/lib/i18n/home";

const valueIcons = [
  { icon: DoodleSun, accentClass: "text-amarelo" },
  { icon: DoodleLeaf, accentClass: "text-cacto" },
  { icon: DoodleWave, accentClass: "text-azul" },
];

export function ValuesSection({ t }: { t: HomeTranslation["values"] }) {
  return (
    <section id="values" className="scroll-mt-24 bg-areia-clara px-6 py-24">
      <div className="mx-auto max-w-6xl">
        <FadeIn className="max-w-2xl">
          <p className="font-hand text-2xl text-terracota">{t.eyebrow}</p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
            {t.heading}
          </h2>
        </FadeIn>
        <div className="mt-14 grid gap-12 md:grid-cols-3">
          {valueIcons.map((media, i) => {
            const item = t.items[i];
            if (!item) return null;
            return (
              <FadeIn key={item.title} delay={i * 0.1}>
                <media.icon className={`w-12 ${media.accentClass}`} />
                <h3 className="mt-5 font-display text-xl font-semibold text-tinta">{item.title}</h3>
                <p className="mt-2 leading-relaxed text-tinta-suave">{item.text}</p>
              </FadeIn>
            );
          })}
        </div>
      </div>
    </section>
  );
}
