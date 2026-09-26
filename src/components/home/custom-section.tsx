import { DoodleLeaf, DoodleStar, DoodleSun, DoodleVase } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import { MotionLink } from "@/components/motion/motion-link";
import { whatsappUrl } from "@/lib/contact";
import type { CommonTranslation } from "@/lib/i18n/common";
import type { HomeTranslation } from "@/lib/i18n/home";

const stepIcons = [DoodleSun, DoodleVase, DoodleStar, DoodleLeaf];
const referenceAccents = [
  "text-azul",
  "text-cacto",
  "text-amarelo",
  "text-argila",
  "text-terracota",
];

export function CustomSection({ t, tc }: { t: HomeTranslation["custom"]; tc: CommonTranslation }) {
  return (
    <section id="custom" className="scroll-mt-24 border-t border-borda/70 px-6 py-24 lg:py-32">
      <div className="mx-auto max-w-6xl">
        <FadeIn className="max-w-2xl">
          <p className="font-hand text-2xl text-azul">{t.eyebrow}</p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
            {t.heading}
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-tinta-suave">{t.text}</p>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-sm font-medium text-tinta-suave">{t.referencesLabel}</span>
            {t.references.map((reference, i) => (
              <span
                key={reference}
                className={`font-hand rounded-full border border-borda bg-areia-clara px-3 py-1 text-base ${referenceAccents[i % referenceAccents.length]}`}
              >
                {reference}
              </span>
            ))}
          </div>
        </FadeIn>
        <div className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          {stepIcons.map((Icon, i) => {
            const step = t.steps[i];
            if (!step) return null;
            return (
              <FadeIn key={step.title} delay={i * 0.1} className="relative">
                <p className="font-hand text-3xl text-terracota">{step.number}</p>
                <Icon className="mt-2 w-10 text-cacto" />
                <h3 className="mt-4 font-display text-xl font-semibold text-tinta">{step.title}</h3>
                <p className="mt-2 leading-relaxed text-tinta-suave">{step.text}</p>
              </FadeIn>
            );
          })}
        </div>
        <div className="mt-14 text-center">
          <MotionLink
            href={whatsappUrl(tc.whatsapp.custom)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-full bg-terracota px-8 py-3.5 text-base font-semibold text-areia transition-colors hover:bg-terracota-escura"
          >
            {t.cta}
          </MotionLink>
          <p className="mt-3 text-sm text-tinta-suave">{t.ctaNote}</p>
        </div>
      </div>
    </section>
  );
}
