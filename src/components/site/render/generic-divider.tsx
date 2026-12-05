import { DoodleDots, DoodleWave } from "@/components/site/print/doodles";
import type { Accent } from "@/lib/shared/content/types";
import { cn } from "@/lib/shared/utils";
import type { Localized } from "./generic-shared";
import { str } from "@/lib/site/render/values";

const DOODLE: Record<Accent, string> = {
  terracota: "text-terracota",
  azul: "text-azul",
  cacto: "text-cacto",
  amarelo: "text-amarelo",
  argila: "text-argila",
};

export function Divider({ t, accent }: { t: Localized; accent: Accent }) {
  const style = str(t["style"]);
  return (
    <div className="flex justify-center px-6 py-8" aria-hidden>
      {style === "dots" ? (
        <DoodleDots className={cn("w-14", DOODLE[accent])} />
      ) : style === "line" ? (
        <hr className="w-full max-w-5xl border-borda" />
      ) : (
        <DoodleWave className={cn("w-20", DOODLE[accent])} />
      )}
    </div>
  );
}
