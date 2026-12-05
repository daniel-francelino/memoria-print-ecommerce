import { FadeIn } from "@/components/site/motion/fade-in";
import type { RichDoc } from "@/lib/shared/content/richtext";
import { cn } from "@/lib/shared/utils";
import { RichTextView } from "./rich-text";
import type { Localized } from "./generic-shared";
import { str } from "@/lib/site/render/values";
import { useRender } from "@/hooks/site/render/use-render";

export function RichTextSection({ t }: { t: Localized }) {
  const { resolve, pictureOf } = useRender();
  const wide = t["width"] === "wide";
  return (
    <section className="px-6 py-16">
      <FadeIn className={cn("mx-auto", wide ? "max-w-5xl" : "max-w-3xl")}>
        {str(t["eyebrow"]) ? (
          <p className="font-hand text-2xl text-terracota-escura">{str(t["eyebrow"])}</p>
        ) : null}
        <RichTextView doc={t["body"] as RichDoc} ctx={{ resolve, pictureOf }} />
      </FadeIn>
    </section>
  );
}
