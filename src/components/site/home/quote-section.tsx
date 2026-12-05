import { DoodleStar } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";

export function QuoteSection({ quote }: { quote: string }) {
  return (
    <section className="px-6 pb-24">
      <FadeIn className="mx-auto max-w-3xl text-center">
        <DoodleStar className="mx-auto w-7 text-amarelo" />
        <p className="font-hand mt-6 text-3xl leading-snug text-argila sm:text-4xl">
          &ldquo;{quote}&rdquo;
        </p>
      </FadeIn>
    </section>
  );
}
