import { DoodleDots, DoodleSun } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import { MotionLink } from "@/components/site/motion/motion-link";
import type { HomeTranslation } from "@/lib/shared/content/section-texts";
import { buttonLink, type ResolvedLinks } from "@/lib/shared/content/link";

export function FinalCtaSection({
  t,
  links,
}: {
  t: HomeTranslation["finalCta"];
  /** Where the two buttons go. */
  links: ResolvedLinks;
}) {
  const signature = buttonLink(links, "ctaSignature");
  const custom = buttonLink(links, "ctaCustom");
  return (
    <section className="px-6 pb-24">
      <FadeIn className="relative mx-auto max-w-5xl overflow-hidden rounded-[2.5rem] bg-terracota px-8 py-20 text-center text-areia">
        <DoodleDots className="pointer-events-none absolute left-8 top-8 w-12 text-areia/40" />
        <DoodleDots className="pointer-events-none absolute bottom-8 right-8 w-12 text-areia/40" />
        <DoodleSun className="mx-auto w-14 text-amarelo" />
        <h2 className="mt-8 font-display text-4xl leading-tight font-semibold sm:text-5xl">
          {t.heading1}
          <br />
          {t.heading2}
        </h2>
        <p className="mx-auto mt-5 max-w-md text-areia/85">{t.text}</p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
          {signature ? (
            <MotionLink
              href={signature.href}
              {...(signature.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="inline-block rounded-full bg-areia px-8 py-3.5 text-base font-semibold text-terracota transition-colors hover:bg-areia-clara"
            >
              {t.ctaSignature}
            </MotionLink>
          ) : null}
          {custom ? (
            <MotionLink
              href={custom.href}
              {...(custom.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="inline-block rounded-full border-2 border-areia px-8 py-3.5 text-base font-semibold text-areia transition-colors hover:bg-areia/10"
            >
              {t.ctaCustom}
            </MotionLink>
          ) : null}
        </div>
      </FadeIn>
    </section>
  );
}
