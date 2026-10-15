import { FadeIn } from "@/components/site/motion/fade-in";
import { Heading, type Localized } from "./generic-shared";
import { str } from "@/lib/site/render/values";

export function Faq({ t }: { t: Localized }) {
  const items = (t["items"] as { question: string; answer: string }[] | undefined) ?? [];
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-3xl space-y-6">
        <Heading heading={str(t["heading"])} />
        <div className="divide-y divide-borda rounded-2xl border border-borda bg-areia-clara">
          {items.map((item, index) => (
            <details key={index} className="group px-5 py-4">
              <summary className="cursor-pointer list-none font-medium text-tinta marker:hidden">
                <span className="flex items-center justify-between gap-4">
                  {item.question}
                  <span
                    aria-hidden
                    className="text-terracota transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </span>
              </summary>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-tinta-suave">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </FadeIn>
    </section>
  );
}
