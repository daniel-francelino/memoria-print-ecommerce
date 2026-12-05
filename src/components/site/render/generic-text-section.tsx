import { FadeIn } from "@/components/site/motion/fade-in";
import { Heading, type Localized } from "./generic-shared";
import { str } from "@/lib/site/render/values";

export function TextSection({ t }: { t: Localized }) {
  const paragraphs = (t["paragraphs"] as string[] | undefined) ?? [];
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-3xl space-y-5">
        <Heading eyebrow={str(t["eyebrow"])} heading={str(t["heading"])} />
        {paragraphs.map((paragraph, index) => (
          <p key={index} className="text-base leading-relaxed text-tinta-suave">
            {paragraph}
          </p>
        ))}
      </FadeIn>
    </section>
  );
}
