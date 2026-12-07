import { ListChecks } from "lucide-react";
import { InlineNote, ToneBadge } from "@/components/erp/catalog/external-supply-parts";
import { SectionCard } from "@/components/shared/admin/section-card";
import {
  AVAILABILITY_DISPLAY_ONLY_NOTE,
  AVAILABILITY_LOADING_NOTE,
  AVAILABILITY_TITLE,
  readinessLines,
  stockRegionLabel,
  stockStatusLabels,
  stockStatusTones,
} from "@/lib/erp/catalog/external-supply-view";
import { formatMoneyIn } from "@/lib/erp/markets/pricing-view";
import { PodAvailabilityState, type PodAvailabilityView } from "@/lib/erp/pod/product-availability";
import type { PodCountryReadiness } from "@/lib/erp/pod/readiness";

export function VariantPodReadinessCard({
  countries,
  names,
  availability,
}: {
  countries: PodCountryReadiness[];
  names: { code: string; name: string }[];
  availability?: PodAvailabilityView | null | undefined;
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
      {availability === undefined ? null : (
        <div className="space-y-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
          <p className="font-medium text-foreground">{AVAILABILITY_TITLE}</p>
          {availability === null ? (
            <p className="text-xs text-muted-foreground">{AVAILABILITY_LOADING_NOTE}</p>
          ) : (
            <>
              {availability.message ? (
                <p className="text-xs text-muted-foreground">{availability.message}</p>
              ) : null}
              {availability.state === PodAvailabilityState.Known ? (
                <ul className="space-y-1">
                  {availability.regions.map((region) => (
                    <li
                      key={region.regionUid}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>{stockRegionLabel(region.regionUid)}</span>
                      <span className="flex items-center gap-2">
                        <ToneBadge tone={stockStatusTones[region.status]}>
                          {stockStatusLabels[region.status]}
                        </ToneBadge>
                        {region.replenishmentDate ? (
                          <span className="text-xs text-muted-foreground">
                            {region.replenishmentDate}
                          </span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="text-xs text-muted-foreground">{AVAILABILITY_DISPLAY_ONLY_NOTE}</p>
            </>
          )}
        </div>
      )}
    </SectionCard>
  );
}
