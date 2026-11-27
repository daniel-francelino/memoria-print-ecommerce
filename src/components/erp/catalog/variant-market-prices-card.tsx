import { Coins, History } from "lucide-react";
import { InlineNote } from "@/components/erp/catalog/external-supply-parts";
import { VariantMarketPriceRow } from "@/components/erp/catalog/variant-market-price-row";
import { SectionCard } from "@/components/shared/admin/section-card";
import type { VariantMarketPricing } from "@/lib/erp/markets/pricing-types";
import { formatMoneyIn } from "@/lib/erp/markets/pricing-view";
import { formatDateTime } from "@/lib/shared/format";
import { priceEventLabels } from "@/lib/shared/markets/pricing-types";

export function VariantMarketPricesCard({
  variantId,
  pricing,
  canWrite,
  canCosts,
  onChanged,
}: {
  variantId: string;
  pricing: VariantMarketPricing;
  canWrite: boolean;
  canCosts: boolean;
  onChanged: () => Promise<void>;
}) {
  const marketName = new Map(pricing.markets.map((item) => [item.marketId, item.countryCode]));

  return (
    <SectionCard
      title="Preços por mercado"
      icon={Coins}
      tip={{
        label: "Sobre os preços por mercado",
        content: (
          <p>
            O preço só é ativado se cobrir custo, frete, taxa do método e a margem mínima do
            mercado, com cotação do fornecedor em produção e dentro do prazo. Ativar um preço não
            abre o mercado.
          </p>
        ),
      }}
    >
      <InlineNote>
        O cálculo usa as regras de ativação: cotação do fornecedor, em produção e dentro do prazo.
        Salve o rascunho para recalcular a economia.
      </InlineNote>
      {pricing.markets.length === 0 ? (
        <InlineNote>Nenhum mercado cadastrado.</InlineNote>
      ) : (
        <ul className="space-y-3">
          {pricing.markets.map((row) => (
            <VariantMarketPriceRow
              key={`${row.marketId}-${row.active?.id ?? "none"}-${row.active?.version ?? 0}-${row.draft?.id ?? "none"}-${row.draft?.version ?? 0}`}
              variantId={variantId}
              row={row}
              canWrite={canWrite}
              canCosts={canCosts}
              onChanged={onChanged}
            />
          ))}
        </ul>
      )}

      {pricing.canSeeEconomics ? (
        <div className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
            <History className="size-4 text-muted-foreground" aria-hidden="true" />
            Histórico de preços
          </h3>
          {pricing.history.length === 0 ? (
            <InlineNote>Ainda não houve registros de preço.</InlineNote>
          ) : (
            <ul className="space-y-1">
              {pricing.history.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span>
                    <span className="font-medium text-foreground">
                      {priceEventLabels[item.event]}
                    </span>
                    <span className="ml-2 text-muted-foreground">
                      {marketName.get(item.marketId) ?? ""}{" "}
                      {formatMoneyIn(item.priceCents, item.currency)}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(item.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </SectionCard>
  );
}
