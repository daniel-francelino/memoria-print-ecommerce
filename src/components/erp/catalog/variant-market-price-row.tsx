import { useState } from "react";
import { InlineNote, ToneBadge, type Tone } from "@/components/erp/catalog/external-supply-parts";
import { MarketEconomicsPanel } from "@/components/erp/catalog/market-economics-panel";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { MoneyField } from "@/components/shared/admin/form-fields";
import { WhyDisabled } from "@/components/shared/admin/why-disabled";
import { Button } from "@/components/shared/ui/button";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  activateMarketPrice,
  retireMarketPrice,
  setVariantMarketPrice,
} from "@/lib/erp/markets/pricing.functions";
import type { MarketPriceView, VariantMarketPriceRow } from "@/lib/erp/markets/pricing-types";
import {
  blocksActivation,
  economicsHeadline,
  formatMoneyIn,
  formatPriceInput,
  parsePriceInput,
  priceDialogText,
  priceEditPolicy,
  type PriceDialogKind,
} from "@/lib/erp/markets/pricing-view";
import { PRICE_CENTS_MAX, PriceState, priceStateLabels } from "@/lib/shared/markets/pricing-types";
import { marketStateLabels } from "@/lib/shared/markets/types";

const stateTones: Record<PriceState, Tone> = {
  [PriceState.Draft]: "neutral",
  [PriceState.Active]: "success",
  [PriceState.Retired]: "warning",
};

type Pending = { kind: PriceDialogKind; price: MarketPriceView };

export function VariantMarketPriceRow({
  variantId,
  row,
  canWrite,
  canCosts,
  onChanged,
}: {
  variantId: string;
  row: VariantMarketPriceRow;
  canWrite: boolean;
  canCosts: boolean;
  onChanged: () => Promise<void>;
}) {
  const action = useServerAction();
  const [input, setInput] = useState(formatPriceInput(row.draft?.priceCents));
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState<Pending | null>(null);

  const draft = row.draft;
  const active = row.active;
  const policy = priceEditPolicy(row.state, row.active !== null);
  const typedCents = parsePriceInput(input);
  const dirty = typedCents !== (row.draft?.priceCents ?? null);
  const blockReason = row.economics ? economicsHeadline(row.economics) : null;
  const economicsBlocks = row.economics ? blocksActivation(row.economics.status) : true;

  const activateReason = !policy.canActivate
    ? policy.note
    : !canCosts
      ? "Ativar o preço exige permissão para ver custos."
      : dirty
        ? "Salve o rascunho antes de ativar."
        : economicsBlocks
          ? (blockReason ?? "A regra de margem mínima ainda não libera este preço.")
          : null;

  const dialog = pending
    ? priceDialogText(pending.kind, {
        priceCents: pending.price.priceCents,
        currency: pending.price.currency,
        marketName: row.name,
        marketState: row.state,
      })
    : null;

  const save = () => {
    if (typedCents === null || typedCents === undefined || typedCents < 1) {
      setError("Informe um preço maior que zero.");
      return;
    }
    if (typedCents > PRICE_CENTS_MAX) {
      setError("Preço acima do limite permitido.");
      return;
    }
    setError(undefined);
    return action.run(
      () =>
        setVariantMarketPrice({
          data: {
            marketId: row.marketId,
            variantId,
            priceCents: typedCents,
            version: row.draft?.version ?? null,
          },
        }),
      { success: "Rascunho do preço salvo.", after: onChanged },
    );
  };

  const confirm = async () => {
    if (!pending) return false;
    const { kind, price } = pending;
    const ok =
      kind === "activate"
        ? await action.run(
            () => activateMarketPrice({ data: { priceId: price.id, version: price.version } }),
            { success: "Preço ativado.", after: onChanged },
          )
        : await action.run(
            () => retireMarketPrice({ data: { priceId: price.id, version: price.version } }),
            {
              success: kind === "discard" ? "Rascunho descartado." : "Preço retirado.",
              after: onChanged,
            },
          );
    if (!ok) await onChanged();
    return ok;
  };

  const priceLine = (label: string, price: MarketPriceView | null) =>
    price ? (
      <p className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium text-foreground">
          {formatMoneyIn(price.priceCents, price.currency)}
        </span>
        <ToneBadge tone={stateTones[price.state]}>{priceStateLabels[price.state]}</ToneBadge>
      </p>
    ) : null;

  return (
    <li className="space-y-3 rounded-lg border border-border bg-card px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-foreground">
            {row.name} ({row.countryCode})
          </span>
          <ToneBadge tone="neutral">{marketStateLabels[row.state]}</ToneBadge>
          <span className="text-xs text-muted-foreground">Moeda: {row.currency}</span>
        </span>
      </div>

      {priceLine("Preço ativo", row.active)}
      {priceLine("Rascunho", row.draft)}
      {!row.active && !row.draft ? (
        <p className="text-muted-foreground">Nenhum preço definido neste mercado.</p>
      ) : null}
      {policy.note ? <InlineNote>{policy.note}</InlineNote> : null}

      {canWrite && policy.canEditDraft ? (
        <form
          className="flex flex-wrap items-end gap-2"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="w-44">
            <MoneyField
              id={`price-${row.marketId}`}
              label={`Preço em ${row.currency}`}
              value={input}
              onValueChange={setInput}
              error={error}
              disabled={action.busy}
            />
          </div>
          <Button type="submit" size="sm" variant="outline" disabled={action.busy || !dirty}>
            Salvar rascunho
          </Button>
        </form>
      ) : null}

      {canWrite ? (
        <div className="flex flex-wrap gap-2">
          {draft ? (
            <WhyDisabled reason={activateReason}>
              <Button
                type="button"
                size="sm"
                disabled={activateReason !== null || action.busy}
                onClick={() => setPending({ kind: "activate", price: draft })}
              >
                Ativar preço
              </Button>
            </WhyDisabled>
          ) : null}
          {active ? (
            <WhyDisabled
              reason={canCosts ? null : "Retirar o preço exige permissão para ver custos."}
            >
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={!canCosts || action.busy}
                onClick={() => setPending({ kind: "retire", price: active })}
              >
                Retirar preço ativo
              </Button>
            </WhyDisabled>
          ) : null}
          {draft ? (
            <WhyDisabled
              reason={canCosts ? null : "Descartar o rascunho exige permissão para ver custos."}
            >
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canCosts || action.busy}
                onClick={() => setPending({ kind: "discard", price: draft })}
              >
                Descartar rascunho
              </Button>
            </WhyDisabled>
          ) : null}
        </div>
      ) : (
        <InlineNote>Você não tem permissão para alterar preços.</InlineNote>
      )}

      {row.economics ? (
        <MarketEconomicsPanel economics={row.economics} stale={dirty} />
      ) : (
        <InlineNote>
          Custo, frete, taxa e margem são exibidos só para quem pode ver custos.
        </InlineNote>
      )}

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={dialog?.title ?? ""}
        description={<p>{dialog?.body ?? ""}</p>}
        confirmLabel={dialog?.confirmLabel ?? "Confirmar"}
        destructive={dialog?.destructive ?? false}
        busy={action.busy}
        onConfirm={confirm}
      />
    </li>
  );
}
