import { type LucideIcon, CalendarClock, CalendarX, CircleCheck, CircleOff } from "lucide-react";
import { useEditingLanguage } from "@/components/cms/editor/language-scope";
import { Badge } from "@/components/shared/ui/badge";
import { formatDate } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import type { Translatable } from "@/lib/shared/content/types";
import type { AnnouncementState } from "@/components/cms/settings/settings-shared";

const todayLocal = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

type AnnouncementValue = {
  enabled: boolean;
  text: Translatable;
  startsOn: string | null;
  endsOn: string | null;
};

const ANNOUNCEMENT_STATES: Record<
  AnnouncementState,
  { icon: LucideIcon; label: string; badge: string }
> = {
  live: { icon: CircleCheck, label: "No ar", badge: "border-cacto/40 bg-cacto/10 text-cacto" },
  scheduled: {
    icon: CalendarClock,
    label: "Agendada",
    badge: "border-azul/40 bg-azul/10 text-azul",
  },
  expired: {
    icon: CalendarX,
    label: "Expirada",
    badge: "border-terracota/40 bg-terracota/10 text-terracota-escura",
  },
  off: {
    icon: CircleOff,
    label: "Desativada",
    badge: "border-border bg-muted text-muted-foreground",
  },
};

/**
 * Where the strip stands (off, scheduled, live, expired) in words and colour, and a sample of it
 * with the text of the language being edited, faded while it would not show.
 */
export function AnnouncementStatus({ value }: { value: AnnouncementValue }) {
  const [language] = useEditingLanguage();
  const today = todayLocal();
  const date = (day: string) => formatDate(`${day}T12:00:00`);

  const state: AnnouncementState = !value.enabled
    ? "off"
    : value.startsOn && today < value.startsOn
      ? "scheduled"
      : value.endsOn && today > value.endsOn
        ? "expired"
        : "live";
  const detail = {
    off: "Não aparece no site enquanto estiver desativada.",
    scheduled: `Aparece a partir de ${value.startsOn ? date(value.startsOn) : ""}, depois de publicada.`,
    expired: `Terminou em ${value.endsOn ? date(value.endsOn) : ""}: já não aparece.`,
    live: value.endsOn
      ? `Aparece no site depois de publicada, até ${date(value.endsOn)}.`
      : "Aparece no site depois de publicada, sem data para terminar.",
  }[state];
  const { icon: Icon, label, badge } = ANNOUNCEMENT_STATES[state];
  const text = value.text[language]?.trim() || value.text.pt?.trim();

  return (
    <div className="space-y-3 rounded-xl border border-border bg-areia-clara p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={cn("gap-1.5", badge)}>
          <Icon className="size-3" aria-hidden="true" />
          {label}
        </Badge>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>
      <div
        aria-label="Exemplo da faixa no topo do site"
        className={cn(
          "rounded-lg bg-terracota px-4 py-2 text-center text-sm text-primary-foreground transition-opacity",
          state !== "live" && "opacity-40",
        )}
      >
        {text || <span className="opacity-80">O texto do aviso aparece aqui.</span>}
      </div>
    </div>
  );
}
