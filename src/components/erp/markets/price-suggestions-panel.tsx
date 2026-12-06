import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { QueryGate, ToneBadge } from "@/components/erp/catalog/external-supply-parts";
import { NumberField, SelectField } from "@/components/shared/admin/form-fields";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { Checkbox } from "@/components/shared/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/shared/ui/table";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { DEFAULT_ENDING_CENTS } from "@/lib/erp/markets/price-suggestions-schemas";
import {
  getPriceSuggestions,
  saveSuggestedDrafts,
} from "@/lib/erp/markets/price-suggestions.functions";
import type { PriceSuggestions } from "@/lib/erp/markets/price-suggestions-types";
import {
  ACTIVE_SUFFIX,
  AMOUNT_INVALID,
  BELOW_MINIMUM_ROW,
  COLUMN_AMOUNT,
  COLUMN_CURRENT,
  COLUMN_EUR,
  COLUMN_MINIMUM,
  COLUMN_PRODUCT,
  COLUMN_STATUS,
  COLUMN_SUGGESTED,
  CURRENCY_LABEL,
  DRAFT_SUFFIX,
  ENDING_HINT,
  ENDING_INVALID,
  ENDING_LABEL,
  LOAD_ERROR,
  NO_CURRENCIES,
  NO_CURRENT,
  NO_ROWS,
  PANEL_INTRO,
  PANEL_TITLE,
  RATE_AS_OF,
  SAVE_DRAFTS,
  SAVE_NOTHING,
  SAVE_PARTIAL,
  SAVE_PERMISSION,
  SAVE_SUCCESS,
  WARNING_ACTIVATION_NOTE,
  WARNING_RATE_OLD,
  SELECT_ALL_LABEL,
  SELECT_ROW_LABEL,
  decideRow,
  formatCentsInput,
  isRateOld,
  parseAmountToCents,
  parseEnding,
  statusLabel,
  statusTone,
  trustWarnings,
} from "@/lib/erp/markets/price-suggestions-view";
import { Action, can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatDateTime, formatMoney } from "@/lib/shared/format";
import { PriceState } from "@/lib/shared/markets/pricing-types";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";

const digits = (value: string) => value.replace(/\D/g, "").slice(0, 2);

function SuggestionTable({
  marketId,
  suggestions,
  canSave,
}: {
  marketId: string;
  suggestions: PriceSuggestions;
  canSave: boolean;
}) {
  const client = useQueryClient();
  const action = useServerAction();
  const { currency, rows } = suggestions;
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      rows.map((row) => [row.variantId, formatCentsInput(row.suggestedPriceCents)]),
    ),
  );
  const [chosen, setChosen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      rows.map((row) => [
        row.variantId,
        decideRow(row, formatCentsInput(row.suggestedPriceCents)).saveable,
      ]),
    ),
  );

  const decisions = rows.map((row) => ({
    row,
    decision: decideRow(row, amounts[row.variantId] ?? ""),
  }));
  const selected = decisions.filter(
    ({ row, decision }) => decision.saveable && chosen[row.variantId] === true,
  );
  const saveableCount = decisions.filter(({ decision }) => decision.saveable).length;
  const allSelected = saveableCount > 0 && selected.length === saveableCount;
  const fxRow = rows.find((row) => row.fxAsOf);
  const fxAsOf = fxRow?.fxAsOf ?? null;
  const rateOld = isRateOld(fxRow?.fxRateAgeHours ?? null);

  function toggleAll(next: boolean) {
    setChosen(Object.fromEntries(decisions.map(({ row }) => [row.variantId, next])));
  }

  async function save() {
    if (selected.length === 0) {
      toast.error(SAVE_NOTHING);
      return;
    }
    const items = selected.flatMap(({ row, decision }) =>
      decision.cents === null
        ? []
        : [{ variantId: row.variantId, priceCents: decision.cents, version: row.currentVersion }],
    );
    const skuBy = new Map(rows.map((row) => [row.variantId, row.sku]));
    let failed: { variantId: string; message: string | null }[] = [];
    await action.run(
      async () => {
        const result = await saveSuggestedDrafts({ data: { marketId, currency, items } });
        if (result.ok) failed = result.outcomes.filter((outcome) => !outcome.ok);
        return result;
      },
      {
        success: () => (failed.length === 0 ? SAVE_SUCCESS : SAVE_PARTIAL),
        after: () => {
          for (const outcome of failed) {
            toast.error(`${skuBy.get(outcome.variantId) ?? ""}: ${outcome.message ?? ""}`);
          }
          return client.invalidateQueries({
            queryKey: [QueryKey.PriceSuggestions, marketId, currency],
          });
        },
      },
    );
  }

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{NO_ROWS}</p>;

  return (
    <div className="space-y-3">
      {fxAsOf ? (
        <p className="text-xs text-muted-foreground">
          {RATE_AS_OF} {formatDateTime(fxAsOf)}{" "}
          {rateOld ? <ToneBadge tone="warning">{WARNING_RATE_OLD}</ToneBadge> : null}
        </p>
      ) : null}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label={SELECT_ALL_LABEL}
                  checked={allSelected}
                  disabled={!canSave || saveableCount === 0}
                  onCheckedChange={(value) => toggleAll(value === true)}
                />
              </TableHead>
              <TableHead>{COLUMN_PRODUCT}</TableHead>
              <TableHead className="text-right">{COLUMN_EUR}</TableHead>
              <TableHead className="text-right">{COLUMN_CURRENT}</TableHead>
              <TableHead className="text-right">{COLUMN_SUGGESTED}</TableHead>
              <TableHead className="text-right">{COLUMN_MINIMUM}</TableHead>
              <TableHead className="min-w-36">{COLUMN_AMOUNT}</TableHead>
              <TableHead>{COLUMN_STATUS}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {decisions.map(({ row, decision }) => {
              const typed = amounts[row.variantId] ?? "";
              const invalid = typed !== "" && parseAmountToCents(typed) === null;
              const tone = decision.belowMinimum ? "negative" : statusTone(row.status);
              return (
                <TableRow
                  key={row.variantId}
                  className={cn(decision.belowMinimum && "bg-terracota/10")}
                  data-below-minimum={decision.belowMinimum ? "true" : undefined}
                >
                  <TableCell>
                    <Checkbox
                      aria-label={`${SELECT_ROW_LABEL} ${row.sku}`}
                      checked={decision.saveable && chosen[row.variantId] === true}
                      disabled={!canSave || !decision.saveable}
                      onCheckedChange={(value) =>
                        setChosen((current) => ({ ...current, [row.variantId]: value === true }))
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{row.productName}</div>
                    <div className="text-xs text-muted-foreground">{row.sku}</div>
                  </TableCell>
                  <TableCell className="text-right">{formatMoney(row.eurPriceCents)}</TableCell>
                  <TableCell className="text-right">
                    {row.currentPriceCents === null ? (
                      NO_CURRENT
                    ) : (
                      <>
                        {formatMoney(row.currentPriceCents, currency)}
                        <div className="text-xs text-muted-foreground">
                          {row.currentState === PriceState.Draft ? DRAFT_SUFFIX : ACTIVE_SUFFIX}
                        </div>
                      </>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.suggestedPriceCents === null
                      ? "-"
                      : formatMoney(row.suggestedPriceCents, currency)}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.minPriceCents === null ? "-" : formatMoney(row.minPriceCents, currency)}
                  </TableCell>
                  <TableCell>
                    <NumberField
                      id={`price-amount-${row.variantId}`}
                      ariaLabel={`${COLUMN_AMOUNT} ${row.sku}`}
                      value={typed}
                      onValueChange={(next) =>
                        setAmounts((current) => ({ ...current, [row.variantId]: next }))
                      }
                      error={invalid ? AMOUNT_INVALID : undefined}
                      hint={decision.belowMinimum ? BELOW_MINIMUM_ROW : undefined}
                      disabled={!canSave}
                    />
                  </TableCell>
                  <TableCell>
                    <ToneBadge tone={tone}>
                      {decision.belowMinimum && row.status === "ok"
                        ? statusLabel("below_minimum")
                        : statusLabel(row.status)}
                    </ToneBadge>
                    {trustWarnings(row).length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1" title={WARNING_ACTIVATION_NOTE}>
                        {trustWarnings(row).map((warning) => (
                          <ToneBadge key={warning} tone="warning">
                            {warning}
                          </ToneBadge>
                        ))}
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {canSave ? (
        <Button
          type="button"
          disabled={action.busy || selected.length === 0}
          onClick={() => void save()}
        >
          {SAVE_DRAFTS} ({selected.length})
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">{SAVE_PERMISSION}</p>
      )}
    </div>
  );
}

export function PriceSuggestionsPanel({
  marketId,
  currencies,
}: {
  marketId: string;
  currencies: string[];
}) {
  const auth = useAuth();
  const [currency, setCurrency] = useState(currencies[0] ?? "");
  const [endingText, setEndingText] = useState(String(DEFAULT_ENDING_CENTS));
  const ending = parseEnding(endingText);
  const query = useQuery({
    queryKey: [QueryKey.PriceSuggestions, marketId, currency, ending],
    queryFn: () =>
      getPriceSuggestions({
        data: { marketId, currency, endingCents: ending ?? DEFAULT_ENDING_CENTS },
      }),
    enabled: currency !== "" && ending !== null,
  });
  const canSave = can(auth, Action.Markets.Configure) && can(auth, Action.Prices.Update);

  return (
    <SectionCard title={PANEL_TITLE} icon={Coins} className="space-y-4">
      <p className="text-sm text-muted-foreground">{PANEL_INTRO}</p>
      {currencies.length === 0 ? (
        <p className="text-sm text-muted-foreground">{NO_CURRENCIES}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              id="price-tool-currency"
              label={CURRENCY_LABEL}
              value={currency}
              onValueChange={setCurrency}
              options={currencies.map((code) => ({ value: code, label: code }))}
            />
            <NumberField
              id="price-tool-ending"
              label={ENDING_LABEL}
              value={endingText}
              onValueChange={(next) => setEndingText(digits(next))}
              hint={ENDING_HINT}
              error={ending === null ? ENDING_INVALID : undefined}
            />
          </div>
          {ending === null ? null : (
            <QueryGate
              result={query.data}
              isError={query.isError}
              onRetry={() => query.refetch()}
              errorTitle={LOAD_ERROR}
            >
              {(data) => (
                <SuggestionTable
                  key={`${data.suggestions.currency}-${data.suggestions.endingCents}-${query.dataUpdatedAt}`}
                  marketId={marketId}
                  suggestions={data.suggestions}
                  canSave={canSave}
                />
              )}
            </QueryGate>
          )}
        </>
      )}
    </SectionCard>
  );
}
