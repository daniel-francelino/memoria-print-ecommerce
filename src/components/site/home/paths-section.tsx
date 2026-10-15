import { DoodleVase, DoodleWave } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import { MotionLink } from "@/components/site/motion/motion-link";
import type { HomeTranslation } from "@/lib/site/i18n/home";
import { buttonLink, type ResolvedLinks } from "@/lib/shared/content/link";

export function PathsSection({
  t,
  links,
}: {
  t: HomeTranslation["paths"];
  /** Where the two cards go; without it, to the catalogue and the custom section. */
  links?: ResolvedLinks;
}) {
  const signature = buttonLink(links, "signature", { href: "/catalog", newTab: false });
  const custom = buttonLink(links, "custom", { href: "#custom", newTab: false });
  return (
    <section id="paths" className="scroll-mt-24 bg-areia-clara px-6 py-24 lg:py-32">
      <div className="mx-auto max-w-6xl">
        <FadeIn className="max-w-2xl">
          <p className="font-hand text-2xl text-terracota">{t.eyebrow}</p>
          <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight text-tinta sm:text-5xl">
            {t.heading}
          </h2>
        </FadeIn>
        <div className="mt-14 grid gap-8 md:grid-cols-2">
          {/* Static tilt classes stay on this plain div — FadeIn's own
              motion.div wraps it from the outside, so the two never fight
              over the element's transform. */}
          <FadeIn>
            <div className="paper-grain relative rounded-[2rem] rounded-bl-[3rem] border border-borda bg-areia p-8 shadow-[6px_8px_0_0] shadow-argila/25 sm:-rotate-1">
              <DoodleVase className="w-11 text-argila" />
              <p className="font-hand mt-4 text-xl text-argila">{t.signature.eyebrow}</p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-tinta">
                {t.signature.heading}
              </h3>
              <p className="mt-3 leading-relaxed text-tinta-suave">{t.signature.text}</p>
              {signature ? (
                <MotionLink
                  href={signature.href}
                  {...(signature.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="mt-6 inline-block rounded-full bg-terracota px-6 py-2.5 text-sm font-semibold text-areia transition-colors hover:bg-terracota-escura"
                >
                  {t.signature.cta}
                </MotionLink>
              ) : null}
            </div>
          </FadeIn>
          <FadeIn delay={0.1}>
            <div className="paper-grain relative rounded-[2rem] rounded-tr-[3rem] border border-borda bg-areia p-8 shadow-[6px_8px_0_0] shadow-azul/20 sm:rotate-1">
              <DoodleWave className="w-11 text-azul" />
              <p className="font-hand mt-4 text-xl text-azul">{t.custom.eyebrow}</p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-tinta">
                {t.custom.heading}
              </h3>
              <p className="mt-3 leading-relaxed text-tinta-suave">{t.custom.text}</p>
              {custom ? (
                <MotionLink
                  href={custom.href}
                  {...(custom.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="mt-6 inline-block rounded-full bg-terracota px-6 py-2.5 text-sm font-semibold text-areia transition-colors hover:bg-terracota-escura"
                >
                  {t.custom.cta}
                </MotionLink>
              ) : null}
            </div>
          </FadeIn>
        </div>
      </div>
    </section>
  );
}
