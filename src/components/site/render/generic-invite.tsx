import { DoodleWave } from "@/components/site/print/doodles";
import { FadeIn } from "@/components/site/motion/fade-in";
import type { Link } from "@/lib/shared/content/link";
import type { Accent } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import { useRender } from "./context";
import { type Localized, str } from "./generic-shared";

/** What a colour of the palette is used for on a filled panel: the panel, its text and its button. */
const PANEL: Record<Accent, { panel: string; button: string; doodle: string }> = {
  terracota: {
    panel: "bg-terracota text-areia",
    button: "bg-areia text-terracota-escura hover:bg-areia-clara",
    doodle: "text-areia/70",
  },
  azul: {
    panel: "bg-azul text-areia",
    button: "bg-areia text-azul hover:bg-areia-clara",
    doodle: "text-areia/70",
  },
  cacto: {
    panel: "bg-cacto text-areia",
    button: "bg-areia text-cacto hover:bg-areia-clara",
    doodle: "text-areia/70",
  },
  amarelo: {
    panel: "bg-amarelo text-tinta",
    button: "bg-tinta text-areia hover:bg-tinta/90",
    doodle: "text-tinta/60",
  },
  argila: {
    panel: "bg-argila text-areia",
    button: "bg-areia text-tinta hover:bg-areia-clara",
    doodle: "text-areia/70",
  },
};

export function Invite({ t, accent }: { t: Localized; accent: Accent }) {
  const { resolve } = useRender();
  const link = resolve(t["link"] as Link | null);
  const style = PANEL[accent];
  return (
    <section className="px-6 py-16">
      <FadeIn
        className={cn("mx-auto max-w-4xl rounded-[2.5rem] px-8 py-16 text-center", style.panel)}
      >
        <DoodleWave className={cn("mx-auto w-20", style.doodle)} />
        <h2 className="mt-6 font-display text-3xl leading-tight font-semibold sm:text-4xl">
          {str(t["heading"])}
        </h2>
        {str(t["text"]) ? (
          <p className="mx-auto mt-4 max-w-lg opacity-90">{str(t["text"])}</p>
        ) : null}
        {link ? (
          <a
            href={link.href}
            {...(link.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            className={cn(
              "mt-8 inline-block rounded-full px-8 py-3.5 text-base font-semibold transition-colors",
              style.button,
            )}
          >
            {str(t["button"])}
          </a>
        ) : null}
      </FadeIn>
    </section>
  );
}
