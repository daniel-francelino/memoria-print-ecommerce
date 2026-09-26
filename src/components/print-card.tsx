import type { Language } from "@/lib/language";
import type { PrintItem } from "@/data/prints";

export function PrintCard({
  print,
  language,
  ctaHref,
  ctaLabel,
  rotateClass = "",
}: {
  print: PrintItem;
  language: Language;
  ctaHref: string;
  ctaLabel: string;
  rotateClass?: string;
}) {
  const text = print.translations[language];

  return (
    <article className={`group ${rotateClass}`}>
      <div className="paper-grain relative rounded-[1.75rem] border border-borda bg-areia-clara p-4 shadow-[6px_8px_0_0] shadow-argila/25 transition-transform duration-300 group-hover:-translate-y-1.5">
        <div className="overflow-hidden rounded-2xl">
          <img
            src={print.image}
            alt={text.alt}
            width={768}
            height={960}
            loading="lazy"
            className="aspect-[4/5] w-full object-cover"
          />
        </div>
      </div>
      <h3 className="mt-6 font-display text-2xl font-semibold text-tinta">{text.title}</h3>
      <p className="mt-2 leading-relaxed text-tinta-suave">{text.text}</p>
      <p className={`font-hand mt-3 text-xl ${print.accentClass}`}>{text.note}</p>
      <a
        href={ctaHref}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-block text-sm font-semibold text-terracota underline decoration-amarelo decoration-2 underline-offset-4 transition-colors hover:text-terracota-escura"
      >
        {ctaLabel}
      </a>
    </article>
  );
}
