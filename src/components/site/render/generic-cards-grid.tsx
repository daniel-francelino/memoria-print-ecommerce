import { FadeIn } from "@/components/site/motion/fade-in";
import type { Link } from "@/lib/shared/content/link";
import type { Accent } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import { Heading, type Localized, Picture } from "./generic-shared";
import { str } from "@/lib/site/render/values";
import { useRender } from "@/hooks/site/render/use-render";

const EDGE: Record<Accent, string> = {
  terracota: "border-terracota",
  azul: "border-azul",
  cacto: "border-cacto",
  amarelo: "border-amarelo",
  argila: "border-argila",
};

export function CardsGrid({ t, accent }: { t: Localized; accent: Accent }) {
  const { resolve, pictureOf } = useRender();
  const cards =
    (t["cards"] as
      | {
          image: { versionId: string } | null;
          imageAlt: string;
          title: string;
          text: string;
          link: Link | null;
        }[]
      | undefined) ?? [];
  const columns = Number(t["columns"]) || 3;
  const grid =
    columns === 2
      ? "sm:grid-cols-2"
      : columns === 4
        ? "sm:grid-cols-2 lg:grid-cols-4"
        : "sm:grid-cols-2 lg:grid-cols-3";
  return (
    <section className="px-6 py-16">
      <FadeIn className="mx-auto max-w-6xl space-y-8">
        {str(t["heading"]) ? (
          <div className="text-center">
            <Heading heading={str(t["heading"])} />
          </div>
        ) : null}
        <ul className={cn("grid gap-5", grid)}>
          {cards.map((card, index) => {
            const link = resolve(card.link);
            const body = (
              <>
                {card.image ? (
                  <Picture
                    url={pictureOf(card.image)}
                    alt={card.imageAlt}
                    className="aspect-[4/3] w-full"
                  />
                ) : null}
                <div className="p-5">
                  <h3 className="font-display text-xl font-semibold text-tinta">{card.title}</h3>
                  {card.text ? (
                    <p className="mt-2 text-sm leading-relaxed text-tinta-suave">{card.text}</p>
                  ) : null}
                </div>
              </>
            );
            const shell = cn(
              "block overflow-hidden rounded-2xl border border-borda border-t-4 bg-areia-clara",
              EDGE[accent],
            );
            return (
              <li key={index}>
                {link ? (
                  <a
                    href={link.href}
                    {...(link.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    className={cn(shell, "transition-transform hover:-translate-y-1")}
                  >
                    {body}
                  </a>
                ) : (
                  <div className={shell}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </FadeIn>
    </section>
  );
}
