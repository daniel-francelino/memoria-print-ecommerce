import { DoodleLeaf, DoodleSun, DoodleWave } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import type { HomeTranslation } from "@/lib/shared/content/section-texts";

const valueIcons = [
  {
    icon: DoodleSun,
    accentClass: "text-amarelo",
    badgeClass: "bg-amarelo/15",
    shadowClass: "shadow-amarelo/25",
  },
  {
    icon: DoodleLeaf,
    accentClass: "text-cacto",
    badgeClass: "bg-cacto/15",
    shadowClass: "shadow-cacto/25",
  },
  {
    icon: DoodleWave,
    accentClass: "text-azul",
    badgeClass: "bg-azul/15",
    shadowClass: "shadow-azul/25",
  },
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
        <div className="mt-14 grid gap-8 md:grid-cols-3">
          {valueIcons.map((media, i) => {
            const item = t.items[i];
            if (!item) return null;
            return (
              // Static tilt stays on this plain div — FadeIn's own motion.div
              // wraps it from the outside, so the two never fight over the
              // element's transform (see PathsSection for the same pattern).
              <div key={item.title} className={i % 2 === 0 ? "sm:-rotate-1" : "sm:rotate-1"}>
                <FadeIn delay={i * 0.1}>
                  <div
                    className={`paper-grain relative h-full rounded-[1.75rem] border border-borda bg-areia p-6 shadow-[6px_8px_0_0] ${media.shadowClass}`}
                  >
                    <div
                      className={`flex h-14 w-14 items-center justify-center rounded-full ${media.badgeClass}`}
                    >
                      <media.icon className={`w-7 ${media.accentClass}`} />
                    </div>
                    <h3 className="mt-5 font-display text-xl font-semibold text-tinta">
                      {item.title}
                    </h3>
                    <p className="mt-2 leading-relaxed text-tinta-suave">{item.text}</p>
                  </div>
                </FadeIn>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
