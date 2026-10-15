import { useEffect, useState } from "react";
import { DoodleDots, DoodleStar, DoodleWave } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import { MotionLink } from "@/components/site/motion/motion-link";
import type { HomeTranslation } from "@/lib/site/i18n/home";
import { buttonLink, type ResolvedLinks } from "@/lib/shared/content/link";

const allPrints = Object.values(
  import.meta.glob<string>("@/assets/site/{collections,custom}/**/*.webp", {
    eager: true,
    import: "default",
    query: "?url",
  }),
);

// Posições (em %) para cada print; a altura segue a proporção original da imagem.
const slots5 = [
  "left-[5%] top-[7%] z-10 w-[51%]",
  "right-[5%] top-[3%] z-20 w-[46%]",
  "bottom-[7%] right-[4%] z-30 w-[43%]",
  "bottom-[5%] left-[9%] z-40 w-[38%]",
  "bottom-[12%] left-[34%] z-50 w-[32%]",
];
const slots3 = [
  "left-[5%] top-[10%] z-10 w-[57%]",
  "right-[5%] top-[4%] z-20 w-[49%]",
  "bottom-[6%] right-[18%] z-30 w-[48%]",
];

type Piece = { src: string; className: string; rotate: number };

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

export type CollageSource = {
  /** Prints chosen in the CMS, in order; without any, the pool is drawn from. */
  chosen: string[];
  /** Draw the chosen prints in a different order on every visit. */
  shuffleChosen: boolean;
  /** Where the prints come from when none was chosen (the showcase); the code's when omitted. */
  pool: string[] | undefined;
};

function buildCollage({ chosen, shuffleChosen, pool }: CollageSource): Piece[] {
  if (chosen.length > 0) {
    // The layout follows how many were chosen: up to three, or four and five.
    const slots = chosen.length <= 3 ? slots3 : slots5;
    const picks = (shuffleChosen ? shuffle(chosen) : chosen).slice(0, slots.length);
    return picks.map((src, i) => ({
      src,
      className: slots[i] ?? "",
      rotate: Math.round((Math.random() * 8 - 4) * 10) / 10,
    }));
  }
  const slots = Math.random() < 0.3 ? slots3 : slots5;
  const picks = shuffle(pool && pool.length > 0 ? pool : allPrints).slice(0, slots.length);
  return picks.map((src, i) => ({
    src,
    className: slots[i] ?? "",
    rotate: Math.round((Math.random() * 8 - 4) * 10) / 10,
  }));
}

function PrintCollage({ alt, source }: { alt: string; source: CollageSource }) {
  // Sorteado só no cliente para não haver diferença entre SSR e hidratação.
  const [pieces, setPieces] = useState<Piece[]>([]);
  const signature = `${source.chosen.join("|")}#${source.shuffleChosen}#${source.pool?.length ?? -1}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setPieces(buildCollage(source)), [signature]);

  return (
    <div
      role="img"
      aria-label={alt}
      className="relative isolate mx-auto aspect-square w-full max-w-lg"
    >
      {pieces.map((p, i) => (
        <img
          key={p.src}
          src={p.src}
          alt=""
          loading="eager"
          style={{ rotate: `${p.rotate}deg`, animationDelay: `${i * 90}ms` }}
          className={`animate-in fade-in absolute h-auto shadow-[0_12px_24px_-10px] shadow-argila/40 duration-700 fill-mode-backwards motion-reduce:animate-none ${p.className}`}
        />
      ))}
    </div>
  );
}

export function HeroSection({
  t,
  links,
  collage,
}: {
  t: HomeTranslation["hero"];
  /** The collage as the CMS configures it; without it, prints of the code drawn at random. */
  collage?: CollageSource;
  /** Where the two buttons go; without it they go to the sections of the static home page. */
  links?: ResolvedLinks;
}) {
  const primary = buttonLink(links, "ctaPrimary", { href: "#paths", newTab: false });
  const secondary = buttonLink(links, "ctaSecondary", { href: "#story", newTab: false });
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
            {primary ? (
              <MotionLink
                href={primary.href}
                {...(primary.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="rounded-full bg-terracota px-8 py-3.5 text-base font-semibold text-areia transition-colors hover:bg-terracota-escura"
              >
                {t.ctaPrimary}
              </MotionLink>
            ) : null}
            {secondary ? (
              <a
                href={secondary.href}
                {...(secondary.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="text-base font-medium text-tinta underline decoration-argila decoration-2 underline-offset-4 transition-colors hover:text-terracota"
              >
                {t.ctaSecondary}
              </a>
            ) : null}
          </div>
        </FadeIn>
        <FadeIn delay={0.15} className="relative">
          <DoodleWave className="absolute -left-8 -top-6 w-20 rotate-[-8deg] text-azul" />
          <PrintCollage
            alt={t.imageAlt}
            source={collage ?? { chosen: [], shuffleChosen: false, pool: undefined }}
          />
          <p className="font-hand absolute -bottom-7 right-6 z-10 rotate-[-2deg] text-2xl text-terracota">
            {t.caption}
          </p>
        </FadeIn>
      </div>
    </section>
  );
}
