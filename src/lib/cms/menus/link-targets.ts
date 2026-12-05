import type { Link } from "@/lib/shared/content/link";
import type { LinkTargets } from "@/lib/cms/publishing/render.functions";

export function describeLink(link: Link | null | undefined, targets: LinkTargets | null): string {
  if (!link) return "Sem link";
  const page = (id: string) => targets?.pages.find((item) => item.id === id);
  switch (link.kind) {
    case "page":
      return `Página: ${page(link.pageId)?.title ?? "(removida)"}`;
    case "anchor": {
      const target = page(link.pageId);
      const block = target?.blocks.find((item) => item.id === link.blockId);
      return `Secção: ${target?.title ?? "(página removida)"} › ${block?.label ?? "(removida)"}`;
    }
    case "collection":
      return `Coleção: ${targets?.collections.find((item) => item.id === link.collectionId)?.name ?? "(removida)"}`;
    case "product":
      return "Print";
    case "bag":
      return "Sacola";
    case "url":
      return `Endereço: ${link.url || "(vazio)"}`;
    case "whatsapp":
      return `WhatsApp: «${link.message.pt || "…"}»`;
    case "email":
      return "Email";
  }
}
