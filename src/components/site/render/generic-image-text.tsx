import { FadeIn } from "@/components/site/motion/fade-in";
import { cn } from "@/lib/shared/utils";
import { Heading, type Localized, Picture } from "./generic-shared";
import { str } from "@/lib/site/render/values";
import { useRender } from "@/hooks/site/render/use-render";

export function ImageText({ t }: { t: Localized }) {
  const { pictureOf } = useRender();
  const right = t["side"] === "right";
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto grid max-w-5xl items-center gap-8 md:grid-cols-2 md:gap-12">
        <Picture
          url={pictureOf(t["image"] as { versionId: string } | null)}
          alt={str(t["alt"])}
          className={cn("aspect-[4/5] w-full rounded-[2rem]", right && "md:order-2")}
        />
        <div className="space-y-4">
          <Heading heading={str(t["heading"])} />
          <p className="whitespace-pre-line text-base leading-relaxed text-tinta-suave">
            {str(t["text"])}
          </p>
        </div>
      </FadeIn>
    </section>
  );
}
