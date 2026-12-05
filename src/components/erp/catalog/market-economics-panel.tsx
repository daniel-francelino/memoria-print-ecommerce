import { InlineNote, ToneBadge } from "@/components/erp/catalog/external-supply-parts";
import { quoteEnvironmentLabel, quoteSourceLabel } from "@/lib/erp/catalog/external-supply-view";
import type { MarketEconomicsView } from "@/lib/erp/markets/pricing-types";
import {
  economicsHeadline,
  economicsRows,
  economicsTone,
  STALE_ECONOMICS_NOTE,
  TAX_NOT_MODELED_NOTE,
} from "@/lib/erp/markets/pricing-view";
import { economicsStatusLabels } from "@/lib/shared/markets/pricing-types";

export function MarketEconomicsPanel({
  economics,
  stale = false,
}: {
  economics: MarketEconomicsView;
  stale?: boolean;
}) {
  const headline = economicsHeadline(economics);
  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-medium text-foreground">Economia do preço</h4>
        <ToneBadge tone={economicsTone(economics.status)}>
          {economicsStatusLabels[economics.status]}
        </ToneBadge>
      </div>
      {stale ? <p className="font-medium text-foreground">{STALE_ECONOMICS_NOTE}</p> : null}
      {headline ? <p className="font-medium text-foreground">{headline}</p> : null}
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {economicsRows(economics).map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="text-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>
      {economics.quoteEnvironment && economics.quoteSource ? (
        <p className="text-xs text-muted-foreground">
          Cotação usada: {quoteSourceLabel(economics.quoteSource)},{" "}
          {quoteEnvironmentLabel(economics.quoteEnvironment)}.
        </p>
      ) : null}
      <InlineNote>{TAX_NOT_MODELED_NOTE}</InlineNote>
    </div>
  );
}
