import { FadeIn } from "@/components/site/motion/fade-in";
import type { Language, PublishedFair } from "@/lib/shared/content/types";
import { useRender } from "./context";
import { Heading, type Localized, str } from "./generic-shared";

/** Days of an edition, in the visitor's language: «12–14 de dezembro de 2026». */
const fairDates = (fair: PublishedFair, language: Language) => {
  const locale = language === "pt" ? "pt-PT" : language === "es" ? "es-ES" : "en-GB";
  const start = new Date(`${fair.startsOn}T12:00:00`);
  const end = new Date(`${fair.endsOn}T12:00:00`);
  const format = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return fair.startsOn === fair.endsOn ? format.format(start) : format.formatRange(start, end);
};

export function Fairs({ t }: { t: Localized }) {
  const { site, language } = useRender();
  const fairs = site.fairs;
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-4xl space-y-6">
        <Heading heading={str(t["heading"])} />
        {str(t["text"]) ? <p className="text-tinta-suave">{str(t["text"])}</p> : null}
        {fairs.length === 0 ? (
          <p className="rounded-2xl bg-areia-clara px-5 py-6 text-tinta-suave">{str(t["empty"])}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {fairs.map((fair) => (
              <li key={fair.id} className="rounded-2xl border border-borda bg-areia-clara p-5">
                <p className="font-hand text-xl text-terracota-escura">
                  {fairDates(fair, language)}
                </p>
                <p className="mt-1 font-display text-xl font-semibold text-tinta">{fair.name}</p>
                {fair.place ? <p className="mt-1 text-sm text-tinta-suave">{fair.place}</p> : null}
                {fair.note[language] ? (
                  <p className="mt-2 text-sm text-tinta-suave">{fair.note[language]}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </FadeIn>
    </section>
  );
}
