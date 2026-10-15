import { Globe, Handshake, Instagram, Store, Tag, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";

type Style = { icon: LucideIcon; className: string };

/** Icon and colour of the usual sources; a source the shop adds later gets the generic tag. */
const styles: { match: RegExp; style: Style }[] = [
  {
    match: /feira|mercado/,
    style: { icon: Store, className: "border-amarelo/50 bg-amarelo/10 text-foreground" },
  },
  {
    match: /instagram|redes|social/,
    style: {
      icon: Instagram,
      className: "border-terracota/40 bg-terracota/10 text-terracota-escura",
    },
  },
  {
    match: /site|loja online|web/,
    style: { icon: Globe, className: "border-azul/40 bg-azul/10 text-azul" },
  },
  {
    match: /recomenda|indica/,
    style: { icon: Handshake, className: "border-cacto/40 bg-cacto/10 text-cacto" },
  },
];

const generic: Style = { icon: Tag, className: "border-border bg-muted text-muted-foreground" };

const styleOf = (name: string): Style => {
  const key = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return styles.find((item) => item.match.test(key))?.style ?? generic;
};

/** Where a customer came from, as an icon and the source's name. */
export function CustomerSourceBadge({ name }: { name: string }) {
  const { icon: Icon, className } = styleOf(name);
  return (
    <Badge variant="outline" className={`gap-1.5 ${className}`}>
      <Icon className="size-3" aria-hidden="true" />
      {name}
    </Badge>
  );
}
