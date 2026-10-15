import { Globe, Handshake, Instagram, Store, Tag, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/shared/ui/badge";
import { StatusBadge, type StatusTone } from "@/components/shared/admin/status-badge";

type Style = { icon: LucideIcon; tone: StatusTone };

/** Icon and colour of the usual sources; a source the shop adds later gets the generic tag. */
const styles: { match: RegExp; style: Style }[] = [
  {
    match: /feira|mercado/,
    style: { icon: Store, tone: "warning" },
  },
  {
    match: /instagram|redes|social/,
    style: {
      icon: Instagram,
      tone: "negative",
    },
  },
  {
    match: /site|loja online|web/,
    style: { icon: Globe, tone: "info" },
  },
  {
    match: /recomenda|indica/,
    style: { icon: Handshake, tone: "success" },
  },
];

const generic: Style = { icon: Tag, tone: "neutral" };

const styleOf = (name: string): Style => {
  const key = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return styles.find((item) => item.match.test(key))?.style ?? generic;
};

/** Where a customer came from, as an icon and the source's name. */
export function CustomerSourceBadge({ name }: { name: string }) {
  const { icon: Icon, tone } = styleOf(name);
  return (
    <StatusBadge tone={tone} icon={Icon}>
      {name}
    </StatusBadge>
  );
}
