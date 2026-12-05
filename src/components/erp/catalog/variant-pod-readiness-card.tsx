import { ListChecks } from "lucide-react";
import { InlineNote, ToneBadge } from "@/components/erp/catalog/external-supply-parts";
import { SectionCard } from "@/components/shared/admin/section-card";
import { readinessLines } from "@/lib/erp/catalog/external-supply-view";
import { formatMoneyIn } from "@/lib/erp/markets/pricing-view";
import type { PodCountryReadiness } from "@/lib/erp/pod/readiness";

export function VariantPodReadinessCard({
  countries,
  names,
}: {
  countries: PodCountryReadiness[];
  names: { code: string; name: string }[];
}) {
  const nameOf = new Map(names.map((item) => [item.code, item.name]));
  return (
    <SectionCard
      title="Prontidão por país"
      icon={ListChecks}
      tip={{
        label: "Sobre a prontidão",
        content: (
          <p>
            Um país fica pronto quando o fornecimento, o vínculo, o destino, a cotação e o mercado
            estão em ordem. Cada pendência aparece uma vez.
          </p>
        ),
      }}
    >
      {countries.length === 0 ? (
        <InlineNote>Nenhum mercado cadastrado para avaliar.</InlineNote>
      ) : (
        <ul className="space-y-2">
          {countries.map((item) => (
            <li
              key={item.country}
              className="space-y-2 rounded-lg border border-border bg-card px-4 py-3 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-foreground">
                  {nameOf.has(item.country)
                    ? `${nameOf.get(item.country)} (${item.country})`
                    : item.country}
                </span>
                <ToneBadge tone={item.ready ? "success" : "warning"}>
                  {item.ready ? "Pronto" : `${item.gaps.length} pendência(s)`}
                </ToneBadge>
              </div>
              {item.ready && item.cost ? (
                <p className="text-xs text-muted-foreground">
                  Custo total (produto e frete):{" "}
                  {formatMoneyIn(item.cost.totalCents, item.cost.currency)}
                </p>
              ) : null}
              {item.gaps.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
                  {readinessLines(item.gaps).map((line, index) => (
                    <li key={item.gaps[index]}>{line}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
