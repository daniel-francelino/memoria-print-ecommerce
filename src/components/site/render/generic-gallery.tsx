import { FadeIn } from "@/components/site/motion/fade-in";
import { useRender } from "./context";
import { Heading, type Localized, Picture, str } from "./generic-shared";

export function Gallery({ t }: { t: Localized }) {
  const { pictureOf } = useRender();
  const images =
    (t["images"] as { image: { versionId: string } | null; alt: string }[] | undefined) ?? [];
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-6xl space-y-8">
        {str(t["heading"]) ? (
          <div className="text-center">
            <Heading heading={str(t["heading"])} />
          </div>
        ) : null}
        <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
          {images.map((item, index) => (
            <li key={index}>
              <Picture
                url={pictureOf(item.image)}
                alt={item.alt}
                className="aspect-square w-full rounded-2xl"
              />
            </li>
          ))}
        </ul>
      </FadeIn>
    </section>
  );
}
