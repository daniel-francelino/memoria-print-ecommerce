import { useEffect, useState } from "react";
import { DoodleDots, DoodleStar, DoodleWave } from "@/components/doodles";
import { FadeIn } from "@/components/motion/fade-in";
import { MotionLink } from "@/components/motion/motion-link";
import type { HomeTranslation } from "@/lib/i18n/home";

const allPrints = Object.values(
  import.meta.glob<string>("@/assets/{collections,custom}/**/*.webp", {
    eager: true,
    import: "default",
    query: "?url",
  }),
);

// Posições (em %) para cada print; a altura segue a proporção original da imagem.
const slots5 = [
  "left-0 top-[4%] z-10 w-[46%]",
  "right-0 top-0 z-20 w-[40%]",
  "bottom-0 right-[4%] z-10 w-[36%]",
  "bottom-0 left-[6%] z-20 w-[26%]",
  "bottom-[10%] left-[40%] z-30 w-[22%]",
];
const slots3 = [
  "left-0 top-[6%] z-10 w-[50%]",
  "right-0 top-0 z-20 w-[40%]",
  "bottom-0 right-[8%] z-30 w-[34%]",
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

function buildCollage(): Piece[] {
  const slots = Math.random() < 0.3 ? slots3 : slots5;
  const picks = shuffle(allPrints).slice(0, slots.length);
  return picks.map((src, i) => ({
    src,
    className: slots[i] ?? "",
    rotate: Math.round((Math.random() * 8 - 4) * 10) / 10,
  }));
}

function PrintCollage({ alt }: { alt: string }) {
  // Sorteado só no cliente para não haver diferença entre SSR e hidratação.
  const [pieces, setPieces] = useState<Piece[]>([]);
  useEffect(() => setPieces(buildCollage()), []);

  return (
    <div role="img" aria-label={alt} className="relative mx-auto aspect-[10/11] w-full max-w-lg">
      {pieces.map((p, i) => (
        <img
          key={p.src}
          src={p.src}
          alt=""
          loading="eager"
          style={{ rotate: `${p.rotate}deg`, animationDelay: `${i * 90}ms` }}
          className={`animate-in fade-in absolute h-auto border-[5px] border-areia shadow-[0_18px_35px_-15px] shadow-argila/50 duration-700 fill-mode-backwards ${p.className}`}
        />
      ))}
    </div>
  );
}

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
          <PrintCollage alt={t.imageAlt} />
          <p className="font-hand absolute -bottom-7 right-6 z-10 rotate-[-2deg] text-2xl text-terracota">
            {t.caption}
          </p>
        </FadeIn>
      </div>
    </section>
  );
}
