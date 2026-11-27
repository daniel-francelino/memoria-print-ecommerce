import { RefreshCw, Receipt } from "lucide-react";
import { useState } from "react";
import { InlineNote, ToneBadge, type Tone } from "@/components/erp/catalog/external-supply-parts";
import { SectionCard } from "@/components/shared/admin/section-card";
import { WhyDisabled } from "@/components/shared/admin/why-disabled";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  outcomeLine,
  QUOTE_FORCE_HINT_NO_LINK,
  QUOTE_FORCE_HINT_NO_PERMISSION,
  quoteBlockHint,
  QUOTE_FORCE_LABEL,
  quoteAgeLabel,
  quoteEnvironmentLabel,
  quoteSourceLabel,
  quoteValidity,
  quoteValidityLabels,
  type OutcomeLine,
  type QuoteValidity,
} from "@/lib/erp/catalog/external-supply-view";
import { formatCostOrPending, formatMoneyIn } from "@/lib/erp/markets/pricing-view";
import type { VariantQuoteDetail } from "@/lib/erp/markets/pricing-types";
import { refreshVariantPodQuotes } from "@/lib/erp/pod/quotes.functions";
import { formatDateTime } from "@/lib/shared/format";
import { QuoteEnvironment } from "@/lib/shared/markets/pricing-types";

const validityTones: Record<QuoteValidity, Tone> = {
  open: "neutral",
  valid: "success",
  expired: "warning",
};

const totalOf = (quote: VariantQuoteDetail) =>
  quote.productCents === null || quote.shippingCents === null
    ? null
    : quote.productCents + quote.shippingCents;

export function VariantPodQuotesCard({
  variantId,
  quotes,
  hasLink,
  canRefresh,
  onChanged,
}: {
  variantId: string;
  quotes: VariantQuoteDetail[];
  hasLink: boolean;
  canRefresh: boolean;
  onChanged: () => Promise<void>;
}) {
  const action = useServerAction();
  const [force, setForce] = useState(false);
  const [outcomes, setOutcomes] = useState<OutcomeLine[]>([]);
  const now = new Date();

  const refresh = () =>
    action.run(
      async () => {
        const result = await refreshVariantPodQuotes({ data: { variantId, force } });
        if (result.ok) setOutcomes(result.outcomes.map(outcomeLine));
        return result;
      },
      { success: "Cotações atualizadas.", after: onChanged },
    );

  const refreshDisabledReason = !hasLink
    ? QUOTE_FORCE_HINT_NO_LINK
    : !canRefresh
      ? QUOTE_FORCE_HINT_NO_PERMISSION
      : null;

  return (
    <SectionCard
      title="Cotações de custo"
      icon={Receipt}
      tip={{
        label: "Sobre as cotações",
        content: (
          <p>
            Custo do produto e do frete por país, como informado pelo fornecedor. «Por apurar»
            significa que o valor ainda não é conhecido: não é zero.
          </p>
        ),
      }}
      actions={
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <WhyDisabled reason={refreshDisabledReason}>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={refreshDisabledReason !== null || action.busy}
              onClick={() => void refresh()}
            >
              <RefreshCw aria-hidden="true" />
              {action.busy ? "Atualizando…" : "Atualizar cotação"}
            </Button>
          </WhyDisabled>
          <div className="flex items-center gap-2">
            <Checkbox
              id="pod-quote-force"
              checked={force}
              onCheckedChange={(checked) => setForce(checked === true)}
              disabled={refreshDisabledReason !== null}
            />
            <Label htmlFor="pod-quote-force">{QUOTE_FORCE_LABEL}</Label>
          </div>
          {refreshDisabledReason ? (
            <p className="text-xs text-muted-foreground">{refreshDisabledReason}</p>
          ) : null}
        </div>
      }
    >
      {quotes.length === 0 ? (
        <InlineNote>Ainda não há cotação de custo para esta variação.</InlineNote>
      ) : (
        <ul className="space-y-2">
          {quotes.map((quote) => {
            const validity = quoteValidity(quote.validUntil, now);
            const total = totalOf(quote);
            const hint = quoteBlockHint(quote.environment, quote.source, validity);
            return (
              <li
                key={quote.id}
                className="space-y-1 rounded-lg border border-border bg-card px-4 py-3 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{quote.country}</span>
                    <span className="text-xs text-muted-foreground">{quote.currency}</span>
                    <ToneBadge
                      tone={quote.environment === QuoteEnvironment.Sandbox ? "warning" : "neutral"}
                      {...(hint ? { title: hint } : {})}
                    >
                      {quoteEnvironmentLabel(quote.environment)}
                    </ToneBadge>
                    <ToneBadge tone="neutral">{quoteSourceLabel(quote.source)}</ToneBadge>
                  </span>
                  <ToneBadge tone={validityTones[validity]}>
                    {quoteValidityLabels[validity]}
                  </ToneBadge>
                </div>
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-3">
                  <div>
                    <dt className="text-xs text-muted-foreground">Produto</dt>
                    <dd>{formatCostOrPending(quote.productCents, quote.currency)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Frete</dt>
                    <dd>{formatCostOrPending(quote.shippingCents, quote.currency)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Total</dt>
                    <dd className="font-medium text-foreground">
                      {total === null ? "Por apurar" : formatMoneyIn(total, quote.currency)}
                    </dd>
                  </div>
                </dl>
                {hint ? <p className="text-xs font-medium text-foreground">{hint}</p> : null}
                <p className="text-xs text-muted-foreground">
                  Cotada {quoteAgeLabel(quote.quotedAt, now)} ({formatDateTime(quote.quotedAt)})
                  {quote.validUntil ? ` · válida até ${formatDateTime(quote.validUntil)}` : ""}
                  {quote.shipmentMethod ? ` · ${quote.shipmentMethod}` : ""}
                  {quote.etaMinDays !== null && quote.etaMaxDays !== null
                    ? ` · ${quote.etaMinDays} a ${quote.etaMaxDays} dias`
                    : ""}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {outcomes.length > 0 ? (
        <div className="space-y-2" aria-live="polite">
          <h3 className="text-sm font-medium text-foreground">Resultado da última atualização</h3>
          <ul className="space-y-1">
            {outcomes.map((line) => (
              <li key={`${line.country}-${line.text}`} className="flex flex-wrap gap-2 text-sm">
                <ToneBadge tone={line.tone}>{line.country}</ToneBadge>
                <span className="text-muted-foreground">{line.text}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </SectionCard>
  );
}
