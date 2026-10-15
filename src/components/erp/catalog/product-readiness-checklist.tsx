import type { Variant } from "@/lib/erp/catalog/types";
import { ActiveStatus } from "@/lib/erp/catalog/types";
import { SectionCard } from "@/components/shared/admin/section-card";

/** What is still missing before the product can be activated. */
export function ProductReadinessChecklist({ variants }: { variants: Variant[] }) {
  const active = variants.filter((variant) => variant.status === ActiveStatus.Active);
  const withoutPrice = active.filter((variant) => variant.priceCents <= 0);

  const items = [
    { done: active.length > 0, text: "Pelo menos uma variação ativa" },
    {
      done: active.length > 0 && withoutPrice.length === 0,
      text:
        withoutPrice.length > 0
          ? `Preço superior a zero em todas as variações ativas (faltam ${withoutPrice.length})`
          : "Preço superior a zero em todas as variações ativas",
    },
  ];

  return (
    <SectionCard padding="sm" as="div">
      <p className="text-sm font-medium text-foreground">Para ativar o produto</p>
      <ul className="mt-2 space-y-1 text-sm">
        {items.map((item) => (
          <li key={item.text} className="flex items-center gap-2 text-muted-foreground">
            <span aria-hidden>{item.done ? "✔" : "○"}</span>
            <span>
              {item.text}
              <span className="sr-only">{item.done ? " — cumprido" : " — em falta"}</span>
            </span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
